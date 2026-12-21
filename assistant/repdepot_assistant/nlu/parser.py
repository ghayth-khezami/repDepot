"""Rule-based understanding: utterance → intent + fields (+ yes / no / cancel / help).

Deterministic, fast (< 1 ms), and testable. It knows the back office's vocabulary in derja, French and
English (``lexicon.py``) and the shape of every value (``slots.py``). The optional LLM fallback is only
asked when this parser finds nothing (see ``llm.py``).
"""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Any

from ..dialogue.specs import INTENTS, IntentSpec
from . import lexicon as lx
from . import slots as sx
from .matcher import Match, PhraseMatcher
from .numbers import find_numbers
from .text import Lang, Tok, detect_lang, join_raw, tokenize

_ACTIONS = PhraseMatcher(lx.ACTIONS)
_ENTITIES = PhraseMatcher(lx.ENTITIES)
_PAGES = PhraseMatcher(lx.PAGES)
_CUES = PhraseMatcher(lx.FIELD_CUES)
_ANSWERS = PhraseMatcher({"yes": lx.YES, "no": lx.NO, "cancel": lx.CANCEL})
_SOCIAL = PhraseMatcher({"greeting": lx.GREETINGS, "thanks": lx.THANKS})

# Fields whose cue words are named differently in FIELD_CUES.
_CUE_ALIASES = {"full_name": "first_name"}
# "create" + entity → intent (an order wins over the client it is for).
_CREATE = (
    ("order", "create_order"),
    ("deposant", "create_deposant"),
    ("client", "create_client"),
    ("product", "create_product"),
)
_SEARCH_TAIL = frozenset({"dans", "in", "parmi", "among", "fi", "في", "les", "la", "le", "the", "el", "l"})
_SEARCH_HEAD = frozenset(
    {"3la", "3al", "ala", "على", "علي", "عل", "sur", "for", "about", "pour", "le", "la", "les", "l", "el", "the"}
)
_LIST_PAGE = {
    "client": "/clients",
    "deposant": "/depots/nouveau",
    "product": "/products",
    "order": "/commands",
    "category": "/categories",
}


@dataclass
class Parsed:
    text: str
    lang: Lang
    intent: str | None = None
    slots: dict[str, Any] = field(default_factory=dict)
    errors: dict[str, str] = field(default_factory=dict)
    answer: str | None = None  # "yes" | "no"
    cancel: bool = False
    help: bool = False
    greeting: bool = False
    thanks: bool = False
    # "create category"… understood but not doable by voice
    unsupported: str | None = None

    @property
    def understood(self) -> bool:
        return bool(
            self.intent or self.slots or self.answer or self.cancel or self.help or self.greeting or self.thanks
        )


def _words(tokens: list[Tok]) -> list[Tok]:
    return [t for t in tokens if not t.is_sep]


def _answer_flags(p: Parsed, tokens: list[Tok]) -> None:
    words = _words(tokens)
    if not words:
        return
    found = _ANSWERS.find(words)
    labels = [m.label for m in found]
    short = len(words) <= 4
    if "cancel" in labels and (short or found[0].label == "cancel"):
        p.cancel = True
    first = found[0] if found and found[0].start == 0 else None
    # "la" is also a French article: "no" only when it opens a short answer ("la, 30 dinar")
    if first and first.label in {"yes", "no"} and (short or first.label == "yes" or words[0].norm != "la"):
        p.answer = first.label
    elif short and labels and all(label == labels[0] for label in labels) and labels[0] in {"yes", "no"}:
        p.answer = labels[0]
    social = {m.label for m in _SOCIAL.find(words)}
    p.greeting = "greeting" in social and len(words) <= 4
    p.thanks = "thanks" in social and len(words) <= 5


def _detect_intent(p: Parsed, tokens: list[Tok], current_intent: str | None) -> list[Match]:
    """Sets p.intent / page; returns the matches of the command words (they are not field values)."""
    words = _words(tokens)
    actions = _ACTIONS.find(tokens)
    entities = _ENTITIES.find(tokens)
    action_labels = {m.label for m in actions}
    entity_labels = [m.label for m in entities]

    if "help" in action_labels and not entity_labels:
        p.help = True
        return actions
    if "create" in action_labels:
        # The entity said first is the object: "ajoute un produit … déposant Sarra" is a product,
        # "nouvelle commande client Ahmed" an order.
        rank = {entity: i for i, (entity, _) in enumerate(_CREATE)}
        creatable = [m for m in entities if m.label in rank]
        if creatable:
            target = min(creatable, key=lambda m: (m.start, rank[m.label]))
            p.intent = dict(_CREATE)[target.label]
            return [*actions, target]
        if "category" in entity_labels:
            p.unsupported = "create_category"
            p.intent, p.slots["page"] = "navigate", "/categories"
            return actions + entities
    if "sell" in action_labels:
        p.intent = "sell"
        return actions + [m for m in entities if m.label == "product"][:1]
    if "search" in action_labels:
        entity = next((e for e in entities), None)
        p.intent = "navigate"
        p.slots["page"] = _LIST_PAGE.get(entity.label, "/products") if entity else "/products"
        used = actions + ([entity] if entity else [])
        after = max(m.end for m in actions)
        skip = set(range(entity.start, entity.end)) if entity else set()
        # "cherche sarra dans les déposants": drop the entity and the trailing "dans les"
        rest = [t for t in tokens[after:] if t.index not in skip]
        while rest and (rest[-1].is_sep or rest[-1].norm in _SEARCH_TAIL):
            rest.pop()
        while rest and (rest[0].is_sep or rest[0].norm in _SEARCH_HEAD):
            rest.pop(0)
        query = sx.parse_text(rest, min_len=1)
        if query:
            p.slots["query"] = query
        return used
    pages = _PAGES.find(tokens)
    if pages and ("navigate" in action_labels or len(words) <= 4):
        p.intent = "navigate"
        p.slots["page"] = pages[0].label
        return actions + pages[:1]
    if not actions and not current_intent and len(words) <= 4:
        refs = sx.extract_refs(tokens, sx.Extraction())
        if refs:  # "D-5-19" alone → open it
            p.intent = "navigate"
            p.slots.update(page="/products", query=refs[0])
            return []
    return actions + entities


def _cue_label(field_name: str) -> str:
    return _CUE_ALIASES.get(field_name, field_name)


def _field_matches(tokens: list[Tok], fields: frozenset[str], skip: set[int]) -> list[Match]:
    wanted = {_cue_label(f) for f in fields}
    if "full_name" in fields or "first_name" in fields:
        wanted |= {"first_name", "last_name"}
    return [m for m in _CUES.find(tokens) if m.label in wanted and not skip.intersection(range(m.start, m.end))]


def _assign_region(
    spec_fields: frozenset[str], label: str, region: list[Tok], ex: sx.Extraction, cues: list[Match]
) -> None:
    free = [t for t in region if t.index not in ex.used]
    if not free:
        return
    start, end = free[0].index, free[-1].index + 1
    if label == "first_name":
        has_last_cue = any(c.label == "last_name" for c in cues)
        if has_last_cue or "last_name" not in spec_fields:
            text = sx.parse_text(free)
            if text:
                ex.set("first_name", sx.nice_name(text), start, end)
        else:
            first, last = sx.split_full_name(free)
            if first:
                ex.set("first_name", first, start, end)
            if last:
                ex.set("last_name", last, start, end)
    elif label in {"last_name", "address", "name"}:
        text = sx.parse_text(free, min_len=3 if label == "address" else 2)
        if text:
            ex.set(label, sx.nice_name(text) if label == "last_name" else text, start, end)
    elif label in {"price", "purchase_price"}:
        sx.extract_amount(free, ex, label, loose=True)
    elif label == "commission":
        spans = find_numbers(free)
        if spans:
            value = int(spans[0].value)
            if value in sx.COMMISSION_VALUES:
                ex.set("commission", value, start, end)
            else:
                ex.error("commission", "commission_values")
    elif label == "phone":
        sx.extract_phone(free, ex)
    elif label == "gender":
        g = sx.parse_gender(free)
        if g:
            ex.set("gender", g, start, end)
    elif label == "owner":
        owner = sx.parse_owner(free)
        if owner:
            ex.set("owner", owner, start, end)
    elif label in {"category", "client"}:
        text = sx.parse_text(free)
        if text:
            ex.set(label, {"query": text}, start, end)
    elif label == "products":
        text = sx.parse_text(free)
        if text and "products" not in ex.values:
            ex.set("products", [{"query": text}], start, end)


def extract_fields(
    tokens: list[Tok],
    spec: IntentSpec,
    *,
    command: list[Match],
    expected: str | None,
    today: date,
) -> sx.Extraction:
    fields = spec.fields | ({"first_name", "last_name"} if spec.head == "full_name" else set())
    ex = sx.Extraction()
    for m in command:
        ex.used.update(range(m.start, m.end))

    # 1. Values with an unmistakable shape, wherever they are in the sentence.
    if "email" in fields:
        sx.extract_email(tokens, ex)
    if "rib" in fields:
        sx.extract_rib(tokens, ex)
    if "phone" in fields:
        sx.extract_phone(tokens, ex)
    if "commission" in fields:
        sx.extract_percent(tokens, ex)
    if "date" in fields:
        sx.extract_date(tokens, ex, today)
    if "gender" in fields:
        sx.extract_gender(tokens, ex)
    if "owner" in fields:
        sx.extract_shop_owner(tokens, ex)
    if "products" in fields:
        refs = sx.extract_refs(tokens, ex)
        if refs:
            ex.values["products"] = [{"ref": r} for r in refs]

    # 2. "cue value" regions: "esmou Ahmed", "sakna fi Manouba", "prix 30"…
    cues = _field_matches(tokens, frozenset(fields), ex.used)
    boundaries = sorted({c.start for c in cues} | {m.start for m in command} | {len(tokens)})
    for cue in cues:
        stop = next(b for b in boundaries if b >= cue.end)
        _assign_region(frozenset(fields), cue.label, tokens[cue.end : stop], ex, cues)
        ex.used.update(range(cue.start, cue.end))

    # 3. Words right after the command: "zid client Ahmed Ben Salah …" / "zid produit poussette …"
    if spec.head and command:
        head_start = max(m.end for m in command)
        head: list[Tok] = []
        for t in tokens[head_start:]:
            if t.index in ex.used or any(c.start == t.index for c in cues) or find_numbers([t]):
                break
            head.append(t)
        if spec.head == "full_name":
            first, last = sx.split_full_name(head)
            if first and "first_name" not in ex.values:
                ex.set("first_name", first, head[0].index, head[-1].index + 1)
                if last and "last_name" not in ex.values:
                    ex.values["last_name"] = last
        elif head:
            _assign_region(frozenset(fields), spec.head, head, ex, cues)

    # 4. Prices said without a cue ("b 25 dinar", "khamsa w 3echrin alf").
    if "price" in fields:
        sx.extract_amount(tokens, ex, "price")

    # 5. The assistant asked for one field: the whole answer is that field ("55 863 578", "Manouba").
    if expected and expected not in ex.values:
        whole = [t for t in tokens if t.index not in ex.used]
        label = "first_name" if expected == "full_name" else expected
        if expected in {"first_name", "full_name"} and "last_name" in fields and "last_name" not in ex.values:
            first, last = sx.split_full_name(whole)
            if first:
                ex.set("first_name", first, 0, 0)
            if last:
                ex.set("last_name", last, 0, 0)
        elif expected == "email":
            sx.extract_email(tokens, ex)
        elif expected == "phone":
            sx.extract_phone(tokens, ex)
        elif expected == "gender":
            g = sx.parse_gender(whole)
            if g:
                ex.set("gender", g, 0, 0)
        elif expected in {"price", "purchase_price"}:
            sx.extract_amount(whole, ex, expected, loose=True)
        elif expected == "products":
            text = sx.parse_text(whole)
            if text:
                ex.set("products", [{"query": text}], 0, 0)
        elif expected == "rib":
            sx.extract_rib(tokens, ex)
            if "rib" not in ex.values:
                ex.error("rib", "rib_digits")
        else:
            _assign_region(frozenset(fields), label, whole, ex, [])

    # 6. One unused number in a product sentence is its price ("zid produit poussette 120").
    if "price" in fields and "price" not in ex.values and spec.name == "create_product":
        sx.extract_amount([t for t in tokens if t.index not in ex.used], ex, "price", loose=True)
    return ex


def parse(
    text: str,
    *,
    current_intent: str | None = None,
    expected: str | None = None,
    previous_lang: Lang = "fr",
    today: date | None = None,
) -> Parsed:
    today = today or date.today()
    tokens = tokenize(text)
    p = Parsed(text=text.strip(), lang=detect_lang(text, previous_lang))
    if not _words(tokens):
        return p
    _answer_flags(p, tokens)
    command = _detect_intent(p, tokens, current_intent)

    # A bare yes / no / cancel is an answer, not a new command.
    if (p.answer or p.cancel) and not p.intent and len(_words(tokens)) <= 3:
        return p

    intent = p.intent or current_intent
    spec = INTENTS.get(intent) if intent else None
    if spec is not None and spec.name != "navigate":
        ex = extract_fields(
            tokens,
            spec,
            command=command if p.intent else [],
            # a sentence with its own command ("ajoute un client …") is not the answer to the last question
            expected=expected if not p.intent else None,
            today=today,
        )
        p.slots.update(ex.values)
        p.errors.update(ex.errors)
    return p


def describe(p: Parsed) -> str:
    """One-line debug summary (logs)."""
    flags = [f for f in ("cancel", "help", "greeting", "thanks") if getattr(p, f)]
    text = join_raw(tokenize(p.text))
    return f"intent={p.intent} answer={p.answer} flags={flags} slots={p.slots} errors={p.errors} text={text!r}"
