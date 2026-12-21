"""The conversation: collect the required fields one by one, resolve them, show a summary, and write only
after the admin says yes.

States of a draft:  collecting (asking one field) → choosing (several matches) → confirming → done.
At any time the admin can correct a field ("le prix c'est 40"), cancel ("annule" / "بطّل"), ask for help,
or open a page; a new command replaces the draft.
"""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any, Literal, Protocol

from rapidfuzz import fuzz

from ..backoffice.actions import ActionResult
from ..backoffice.client import BackofficeError, SessionExpired, Unreachable
from ..backoffice.resolver import Candidate, Resolution
from ..nlu import lexicon as lx
from ..nlu.matcher import PhraseMatcher
from ..nlu.parser import Parsed, parse
from ..nlu.text import Lang, fold, tokenize
from .messages import field_label, gender_label, intent_title, money, say
from .specs import INTENTS, IntentSpec

log = logging.getLogger(__name__)

State = Literal["idle", "asking", "choosing", "confirming", "done", "error"]
_ENTITY_FIELDS = ("owner", "category", "client", "products")
_MAX_ATTEMPTS = 3
# Words that show the sentence is about the back office (then "not understood", otherwise "out of scope").
# Prepositions that only cue a field inside a command ("pour", "for", "lel") prove nothing on their own.
_WEAK_CUES = frozenset({"pour", "for", "lel", "date", "nhar", "item", "items", "called"})
_APP_WORDS = PhraseMatcher(
    {
        **{f"a:{k}": v for k, v in lx.ACTIONS.items()},
        **{f"e:{k}": v for k, v in lx.ENTITIES.items()},
        **{k: tuple(w for w in v if w not in _WEAK_CUES) for k, v in lx.FIELD_CUES.items()},
    }
)
_ORDINALS: dict[str, int] = {
    **dict.fromkeys(
        [
            "1",
            "premier",
            "premiere",
            "first",
            "loul",
            "lowel",
            "lawla",
            "lewla",
            "الاول",
            "الاولي",
            "اول",
            "واحد",
            "un",
            "one",
        ],
        0,
    ),
    **dict.fromkeys(
        ["2", "deuxieme", "second", "thani", "thenya", "الثاني", "الثانيه", "ثاني", "deux", "two", "زوز"], 1
    ),
    **dict.fromkeys(["3", "troisieme", "third", "thaleth", "الثالث", "الثالثه", "trois", "three"], 2),
    **dict.fromkeys(["4", "quatrieme", "fourth", "rabe3", "الرابع", "الرابعه", "quatre", "four"], 3),
}


class Resolves(Protocol):
    async def category(self, said: str) -> Resolution: ...
    async def category_names(self) -> list[str]: ...
    async def person(self, kind: Literal["deposant", "client"], said: str) -> Resolution: ...
    async def product(self, item: dict[str, str]) -> Resolution: ...
    async def latest_contract(self, deposant_id: str) -> dict[str, Any] | None: ...


Executor = Callable[[str, dict[str, Any], dict[str, Any], Lang], Awaitable[ActionResult]]
Fallback = Callable[[str, Lang], Awaitable[Parsed | None]]


@dataclass
class Reply:
    text: str
    lang: Lang
    state: State
    card: dict[str, Any] | None = None
    options: list[dict[str, str]] | None = None
    navigate: str | None = None
    refresh: list[str] = field(default_factory=list)
    # field the next answer fills (the client keeps listening without the wake word)
    expect: str | None = None


@dataclass
class Draft:
    intent: str
    slots: dict[str, Any] = field(default_factory=dict)
    resolved: dict[str, Any] = field(default_factory=dict)
    asking: str | None = None
    attempts: dict[str, int] = field(default_factory=dict)
    choosing: tuple[str, list[Candidate]] | None = None
    confirming: bool = False

    @property
    def spec(self) -> IntentSpec:
        return INTENTS[self.intent]


def _fmt_phone(p: str) -> str:
    return f"{p[:2]} {p[2:5]} {p[5:]}" if len(p) == 8 else p


class DialogueManager:
    def __init__(
        self,
        resolver: Resolves,
        executor: Executor,
        *,
        fallback: Fallback | None = None,
        today: Callable[[], date] = date.today,
    ) -> None:
        self._resolver = resolver
        self._execute = executor
        self._fallback = fallback
        self._today = today
        self.lang: Lang = "fr"
        self.draft: Draft | None = None

    # ─────────────────────────────── entry points ───────────────────────────────

    async def handle_text(self, text: str) -> Reply:
        draft = self.draft
        p = parse(
            text,
            current_intent=draft.intent if draft else None,
            expected=draft.asking if draft and not draft.confirming else None,
            previous_lang=self.lang,
            today=self._today(),
        )
        self.lang = p.lang
        log.debug("parsed %s", p)

        if p.cancel:
            had = self.draft is not None
            self.draft = None
            return Reply(say("cancelled" if had else "nothing_to_cancel", self.lang), self.lang, "idle")

        if draft and draft.choosing and not p.intent:
            picked = self._pick_option(text, draft.choosing[1])
            if picked is not None:
                return await self._chosen(draft, picked)

        if p.help:
            prefix = say("help", self.lang)
            return self._with_prefix(prefix, await self._advance()) if self.draft else Reply(prefix, self.lang, "idle")

        if p.intent == "navigate":
            return self._navigate(p)

        if p.intent:
            return await self._start_or_update(p)

        if draft:
            return await self._continue(draft, p)

        if p.greeting:
            return Reply(say("greeting", self.lang), self.lang, "idle")
        if p.thanks:
            return Reply(say("thanks", self.lang), self.lang, "idle")
        return await self._unknown(p)

    async def handle_choice(self, value: str) -> Reply:
        """Buttons of the card: "confirm", "cancel", "edit", or the id of an option."""
        draft = self.draft
        if value == "cancel":
            self.draft = None
            return Reply(say("cancelled", self.lang), self.lang, "idle")
        if draft is None:
            return Reply(say("nothing_to_cancel", self.lang), self.lang, "idle")
        if value == "confirm":
            if draft.confirming:
                return await self._commit(draft)
            return await self._advance()
        if draft.choosing:
            option = next((o for o in draft.choosing[1] if o.id == value), None)
            if option is not None:
                return await self._chosen(draft, option)
        return await self._advance()

    async def handle_field(self, name: str, value: str) -> Reply:
        """A field typed or corrected on the card."""
        draft = self.draft
        if draft is None or name not in draft.spec.fields | {"first_name", "last_name"}:
            return await self._advance() if draft else Reply(say("nothing_to_cancel", self.lang), self.lang, "idle")
        p = parse(value, current_intent=draft.intent, expected=name, previous_lang=self.lang, today=self._today())
        if name not in p.slots and value.strip() and name in {"first_name", "last_name", "address", "name"}:
            p.slots[name] = value.strip()
        self._merge(draft, p)
        return await self._advance()

    # ─────────────────────────────── steps ───────────────────────────────

    def _navigate(self, p: Parsed) -> Reply:
        page = str(p.slots.get("page") or "/")
        query = p.slots.get("query")
        label = say(
            "navigate_search" if query else "navigate", self.lang, page=_page_label(page, self.lang), query=query or ""
        )
        if p.unsupported:
            label = say("unsupported_create_category", self.lang)
        path = f"{page}?search={query}" if query else page
        if self.draft:  # a page opened in the middle of a draft keeps the draft
            label = f"{label} {self._question(self.draft)}".strip()
        state: State = "asking" if self.draft else "done"
        return Reply(label, self.lang, state, navigate=path, expect=self.draft.asking if self.draft else None)

    async def _start_or_update(self, p: Parsed) -> Reply:
        assert p.intent
        prefix = ""
        if self.draft and self.draft.intent != p.intent:
            prefix = say("switched", self.lang, previous=intent_title(self.draft.intent, self.lang).lower())
            self.draft = None
        if self.draft is None:
            self.draft = Draft(p.intent)
        self._merge(self.draft, p)
        return self._with_prefix(prefix, await self._advance()) if prefix else await self._advance()

    async def _continue(self, draft: Draft, p: Parsed) -> Reply:
        if draft.confirming:
            if p.slots:  # a correction while confirming
                self._merge(draft, p)
                return await self._advance()
            if p.answer == "yes":
                return await self._commit(draft)
            if p.answer == "no":
                draft.confirming = False
                draft.asking = None
                return Reply(say("what_to_change", self.lang), self.lang, "asking", card=self._card(draft), expect="")
            return self._with_prefix(say("confirm_again", self.lang), self._confirm_reply(draft))

        asked = draft.asking
        self._merge(draft, p)
        if asked and asked not in draft.slots and not (asked == "first_name" and "last_name" in p.slots):
            draft.attempts[asked] = draft.attempts.get(asked, 0) + 1
            if draft.attempts[asked] >= _MAX_ATTEMPTS:
                return Reply(
                    say("give_up_field", self.lang, field=field_label(asked, self.lang).lower()),
                    self.lang,
                    "asking",
                    card=self._card(draft),
                    expect=asked,
                )
            if asked in p.errors:
                return self._ask(draft, asked, prefix=say(f"error_{p.errors[asked]}", self.lang))
            if not p.slots:
                return self._ask(draft, asked, prefix=say("not_understood", self.lang))
        return await self._advance()

    async def _unknown(self, p: Parsed) -> Reply:
        if self._fallback is not None:
            try:
                guess = await self._fallback(p.text, self.lang)
            except Exception:  # the fallback is best-effort: never break the conversation
                log.exception("LLM fallback failed")
                guess = None
            if guess is not None and guess.intent:
                guess.lang = self.lang
                return self._navigate(guess) if guess.intent == "navigate" else await self._start_or_update(guess)
        about_app = bool(_APP_WORDS.find(tokenize(p.text)))
        return Reply(say("not_understood" if about_app else "out_of_scope", self.lang), self.lang, "idle")

    def _merge(self, draft: Draft, p: Parsed) -> None:
        for name, value in p.slots.items():
            if name in ("page", "query"):
                continue
            if draft.slots.get(name) != value:
                draft.slots[name] = value
                draft.resolved.pop(name, None)
                if name == "owner":
                    draft.resolved.pop("contract", None)
                    if value.get("shop"):  # the shop's own article has no commission
                        draft.slots.pop("commission", None)
        for name in p.slots:
            draft.attempts.pop(name, None)
        draft.confirming = False
        draft.choosing = None

    async def _advance(self) -> Reply:
        """Resolve what can be resolved, then ask the next missing field or confirm."""
        draft = self.draft
        if draft is None:
            return Reply(say("not_understood", self.lang), self.lang, "idle")
        spec = draft.spec
        for slot in spec.slots:
            if slot.default and draft.slots.get(slot.name) is None:
                default = slot.default(draft.slots)
                if default is not None:
                    draft.slots[slot.name] = default
        try:
            pending = await self._resolve(draft)
        except SessionExpired:
            return Reply(say("session_expired", self.lang), self.lang, "error")
        except Unreachable:
            return Reply(say("api_unreachable", self.lang), self.lang, "error", card=self._card(draft))
        if pending is not None:
            return pending
        missing = spec.missing(draft.slots)
        missing += [
            n
            for n in _ENTITY_FIELDS
            if n in spec.fields and draft.slots.get(n) and n not in draft.resolved and n not in missing
        ]
        if missing:
            return self._ask(draft, missing[0])
        draft.asking = None
        draft.confirming = True
        return self._confirm_reply(draft)

    async def _resolve(self, draft: Draft) -> Reply | None:
        for name in _ENTITY_FIELDS:
            raw = draft.slots.get(name)
            if not raw or name in draft.resolved or name not in draft.spec.fields:
                continue
            if name == "owner" and raw.get("shop"):
                draft.resolved["owner"] = {"shop": True}
                continue
            if name == "products":
                reply = await self._resolve_products(draft, raw)
                if reply is not None:
                    return reply
                continue
            said = str(raw.get("query", ""))
            if name == "category":
                res = await self._resolver.category(said)
            else:
                res = await self._resolver.person("deposant" if name == "owner" else "client", said)
            if res.ok and res.value is not None:
                draft.resolved[name] = res.value
                if name == "owner":
                    draft.resolved["contract"] = await self._todays_contract(res.value.id)
                continue
            draft.slots.pop(name, None)
            if res.status == "ambiguous":
                draft.choosing = (name, res.options)
                return self._choose(draft, res.options)
            if name == "category":
                options = ", ".join(await self._resolver.category_names())
                return self._ask(draft, name, prefix=say("not_found_category", self.lang, query=said, options=options))
            return self._ask(draft, name, prefix=say(f"not_found_{name}", self.lang, query=said))
        return None

    async def _resolve_products(self, draft: Draft, items: list[dict[str, str]]) -> Reply | None:
        found: list[Candidate] = list(draft.resolved.get("_products_partial", []))
        for item in items[len(found) :]:
            res = await self._resolver.product(item)
            label = item.get("ref") or item.get("query", "")
            if res.status == "ambiguous":
                draft.resolved["_products_partial"] = found
                draft.choosing = ("products", res.options)
                return self._choose(draft, res.options)
            if res.status == "unavailable" and res.value is not None:
                draft.slots.pop("products", None)
                draft.resolved.pop("_products_partial", None)
                return self._ask(draft, "products", prefix=say("not_for_sale", self.lang, ref=label, status=res.detail))
            if not res.ok or res.value is None:
                draft.slots.pop("products", None)
                draft.resolved.pop("_products_partial", None)
                return self._ask(draft, "products", prefix=say("not_found_products", self.lang, query=label))
            if all(c.id != res.value.id for c in found):
                found.append(res.value)
        draft.resolved.pop("_products_partial", None)
        draft.resolved["products"] = found
        return None

    async def _todays_contract(self, deposant_id: str) -> dict[str, Any] | None:
        """A déposant's article joins the contract opened today; otherwise a new contract is created."""
        latest = await self._resolver.latest_contract(deposant_id)
        if latest and str(latest.get("createdAt", ""))[:10] == self._today().isoformat():
            return latest
        return None

    async def _chosen(self, draft: Draft, picked: Candidate) -> Reply:
        assert draft.choosing
        name = draft.choosing[0]
        draft.choosing = None
        if name == "products":
            partial: list[Candidate] = list(draft.resolved.pop("_products_partial", []))
            partial.append(picked)
            draft.resolved["_products_partial"] = partial
        else:
            draft.slots[name] = {"query": picked.label}
            draft.resolved[name] = picked
            if name == "owner":
                draft.resolved["contract"] = await self._todays_contract(picked.id)
        return await self._advance()

    async def _commit(self, draft: Draft) -> Reply:
        try:
            result = await self._execute(draft.intent, dict(draft.slots), dict(draft.resolved), self.lang)
        except SessionExpired:
            return Reply(say("session_expired", self.lang), self.lang, "error")
        except Unreachable:
            return Reply(say("api_unreachable", self.lang), self.lang, "error", card=self._card(draft))
        except BackofficeError as exc:
            # e.g. "email déjà utilisé": keep the draft so the admin can fix that field
            draft.confirming = False
            return Reply(
                say("api_error", self.lang, message=exc.message), self.lang, "asking", card=self._card(draft), expect=""
            )
        self.draft = None
        return Reply(result.message, self.lang, "done", navigate=result.navigate, refresh=result.refresh)

    # ─────────────────────────────── replies ───────────────────────────────

    def _question(self, draft: Draft) -> str:
        if draft.confirming:
            return say("confirm_again", self.lang)
        return say(f"ask_{draft.asking}", self.lang) if draft.asking else ""

    def _ask(self, draft: Draft, name: str, prefix: str = "") -> Reply:
        draft.asking = name
        draft.confirming = False
        text = f"{prefix} {say(f'ask_{name}', self.lang)}".strip() if prefix else say(f"ask_{name}", self.lang)
        return Reply(text, self.lang, "asking", card=self._card(draft), expect=name)

    def _choose(self, draft: Draft, options: list[Candidate]) -> Reply:
        labels = " / ".join(f"{i + 1}. {o.label}" for i, o in enumerate(options))
        return Reply(
            say("choose", self.lang, options=labels),
            self.lang,
            "choosing",
            card=self._card(draft),
            options=[{"id": o.id, "label": o.label} for o in options],
            expect=draft.choosing[0] if draft.choosing else None,
        )

    def _confirm_reply(self, draft: Draft) -> Reply:
        summary = f"{intent_title(draft.intent, self.lang)} : {self._summary(draft)}"
        return Reply(say("confirm", self.lang, summary=summary), self.lang, "confirming", card=self._card(draft))

    @staticmethod
    def _with_prefix(prefix: str, reply: Reply) -> Reply:
        reply.text = f"{prefix} {reply.text}".strip()
        return reply

    def _pick_option(self, text: str, options: list[Candidate]) -> Candidate | None:
        words = [t.norm for t in tokenize(text) if not t.is_sep]
        for w in words:
            idx = _ORDINALS.get(w)
            if idx is not None and idx < len(options):
                return options[idx]
        scored = sorted(((fuzz.WRatio(fold(text), fold(o.label)), o) for o in options), key=lambda x: -x[0])
        if scored and scored[0][0] >= 75 and (len(scored) == 1 or scored[0][0] - scored[1][0] >= 8):
            return scored[0][1]
        return None

    # ── what is shown / said about the draft ──

    def _display(self, draft: Draft, name: str) -> str | None:
        value = draft.slots.get(name)
        resolved = draft.resolved.get(name)
        if value in (None, "", []):
            return None
        if name == "phone":
            return _fmt_phone(str(value))
        if name in ("price", "purchase_price"):
            return money(float(value))
        if name == "commission":
            return f"{value} %"
        if name == "gender":
            return gender_label(str(value), self.lang)
        if name == "owner":
            if (isinstance(resolved, dict) and resolved.get("shop")) or value.get("shop"):
                return {"ar": "البوتيك", "fr": "Boutique", "en": "Shop"}[self.lang]
            return resolved.label if isinstance(resolved, Candidate) else str(value.get("query"))
        if name in ("category", "client"):
            return resolved.label if isinstance(resolved, Candidate) else str(value.get("query"))
        if name == "products":
            if isinstance(resolved, list):
                return ", ".join(c.label for c in resolved)
            return ", ".join(i.get("ref") or i.get("query", "") for i in value)
        if name == "date":
            d = date.fromisoformat(str(value))
            return d.strftime("%d/%m/%Y")
        return str(value)

    def _card(self, draft: Draft) -> dict[str, Any]:
        names = [s.name for s in draft.spec.slots]
        rows: list[dict[str, Any]] = []
        for name in names:
            slot = draft.spec.slot(name)
            required = bool(slot and slot.is_required(draft.slots))
            value = self._display(draft, name)
            if value is None and not required:
                continue
            rows.append({"name": name, "label": field_label(name, self.lang), "value": value, "required": required})
        if draft.intent == "create_product" and isinstance(draft.resolved.get("owner"), Candidate):
            contract = draft.resolved.get("contract")
            rows.append(
                {
                    "name": "contract",
                    "label": field_label("contract", self.lang),
                    "value": contract.get("contractNumber")
                    if contract
                    else {
                        "ar": "كونترا جديد (3 أشهر)",
                        "fr": "Nouveau contrat (3 mois)",
                        "en": "New contract (3 months)",
                    }[self.lang],
                    "required": False,
                    "readonly": True,
                }
            )
        if draft.intent in ("create_order", "sell") and isinstance(draft.resolved.get("products"), list):
            total = sum(float(c.data.get("PrixVente") or 0) for c in draft.resolved["products"])
            rows.append({"name": "total", "label": "Total", "value": money(total), "required": False, "readonly": True})
        return {
            "intent": draft.intent,
            "title": intent_title(draft.intent, self.lang),
            "fields": rows,
            "asking": draft.asking,
            "confirming": draft.confirming,
        }

    def _summary(self, draft: Draft) -> str:
        parts: list[str] = []
        if "first_name" in draft.slots or "last_name" in draft.slots:
            parts.append(f"{draft.slots.get('first_name', '')} {draft.slots.get('last_name', '')}".strip())
        for name in [s.name for s in draft.spec.slots]:
            if name in ("first_name", "last_name"):
                continue
            value = self._display(draft, name)
            if value:
                parts.append(
                    value
                    if name in ("name", "phone", "address", "email")
                    else f"{field_label(name, self.lang)} {value}"
                )
        return ("، " if self.lang == "ar" else ", ").join(parts)


def _page_label(path: str, lang: Lang) -> str:
    return lx.PAGE_LABELS.get(path, {}).get(lang, path)
