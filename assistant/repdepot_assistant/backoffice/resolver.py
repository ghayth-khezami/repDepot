"""Turns what the admin said ("Fatma", "فاطمة", "22 111 333", "puériculture", "D-5-19") into back-office ids.

Search order for people: phone digits → API search → fuzzy match over the (cached) list, comparing
Arabic-script names with Latin ones through a rough transliteration. Never picks silently between close
candidates: it returns the options and the assistant asks which one.
"""

from __future__ import annotations

import re
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass, field
from typing import Any, Literal

from rapidfuzz import fuzz

from ..nlu.text import fold, is_arabic
from .client import Backoffice

Status = Literal["ok", "not_found", "ambiguous", "unavailable"]

_MATCH = 78.0  # minimum similarity to accept a name
_MARGIN = 8.0  # the best must beat the second by this much, else ask
_CACHE_SECONDS = 60.0

_AR_TO_LATIN = {
    "ا": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "j", "ح": "h", "خ": "kh", "د": "d", "ذ": "dh", "ر": "r",
    "ز": "z", "س": "s", "ش": "ch", "ص": "s", "ض": "dh", "ط": "t", "ظ": "dh", "ع": "a", "غ": "gh", "ف": "f",
    "ق": "k", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "a", "و": "ou", "ي": "i", "ء": "",
}  # fmt: skip

# Everyday derja / French words → words found in the category names.
_CATEGORY_SYNONYMS: dict[str, str] = {
    **dict.fromkeys(
        ["حوايج", "7wayej", "hwayej", "lbes", "لبسه", "habits", "habit", "clothes", "robe", "body"], "vetements"
    ),
    **dict.fromkeys(["لعب", "l3ab", "jouet", "jouets", "toys", "toy", "eveil", "jeux"], "eveil jeux"),
    **dict.fromkeys(["عربه", "karrousa", "poussette", "siege auto", "biberon", "puericulture"], "puericulture"),
    **dict.fromkeys(["صباط", "sbabet", "chaussures", "chaussure", "shoes"], "chaussures"),
    **dict.fromkeys(["فرش", "سرير", "lit", "chambre", "berceau"], "chambre bebe"),
    **dict.fromkeys(["ام", "omm", "maman", "grossesse", "allaitement"], "maman"),
}


def latin(text: str) -> str:
    """Rough Arabic → Latin (فاطمة → fatma, أحمد بن صالح → ahmd bn salh) for fuzzy name matching."""
    folded = fold(text)
    if not is_arabic(folded):
        return folded
    return "".join(_AR_TO_LATIN.get(c, c) for c in folded)


def _skeleton(text: str) -> str:
    """Consonants only: makes "ahmed" ≈ "ahmd" ≈ "a7med"."""
    t = latin(text).replace("7", "h").replace("3", "a").replace("9", "k").replace("5", "kh")
    return re.sub(r"[aeiouy\s\-']", "", t)


def similarity(said: str, known: str) -> float:
    a, b = latin(said), latin(known)
    return max(fuzz.WRatio(a, b), fuzz.ratio(_skeleton(said), _skeleton(known)) - 5)


@dataclass(frozen=True, slots=True)
class Candidate:
    id: str
    label: str
    data: dict[str, Any] = field(default_factory=dict, compare=False)


@dataclass(slots=True)
class Resolution:
    status: Status
    value: Candidate | None = None
    options: list[Candidate] = field(default_factory=list)
    detail: str = ""

    @property
    def ok(self) -> bool:
        return self.status == "ok"


def pick(said: str, candidates: Sequence[Candidate], key: Callable[[Candidate], str] | None = None) -> Resolution:
    """Best fuzzy match, or the close options when it is not clear-cut."""
    if not candidates:
        return Resolution("not_found")
    scored = sorted(((similarity(said, key(c) if key else c.label), c) for c in candidates), key=lambda x: -x[0])
    best_score, best = scored[0]
    if best_score < _MATCH:
        return Resolution("not_found")
    close = [c for s, c in scored if s >= max(_MATCH, best_score - _MARGIN)]
    if len(close) == 1:
        return Resolution("ok", best)
    return Resolution("ambiguous", options=close[:4])


def _person_label(p: dict[str, Any]) -> str:
    return f"{p.get('firstName', '')} {p.get('lastName', '')}".strip()


def _digits(text: str) -> str:
    return re.sub(r"\D", "", text)


class _Cached:
    def __init__(self) -> None:
        self.value: list[dict[str, Any]] | None = None
        self.at = 0.0

    async def get(self, load: Callable[[], Awaitable[list[dict[str, Any]]]]) -> list[dict[str, Any]]:
        if self.value is None or time.monotonic() - self.at > _CACHE_SECONDS:
            self.value = await load()
            self.at = time.monotonic()
        return self.value

    def clear(self) -> None:
        self.value = None


class Resolver:
    """One per WebSocket session (its caches belong to the signed-in admin)."""

    def __init__(self, api: Backoffice, token: Callable[[], str]) -> None:
        self._api = api
        self._token = token
        self._categories = _Cached()
        self._deposants = _Cached()
        self._clients = _Cached()

    def invalidate(self) -> None:
        self._categories.clear()
        self._deposants.clear()
        self._clients.clear()

    # ── categories ──
    async def category_names(self) -> list[str]:
        rows = await self._categories.get(lambda: self._api.categories(self._token()))
        return [str(r["categoryName"]) for r in rows]

    async def category(self, said: str) -> Resolution:
        rows = await self._categories.get(lambda: self._api.categories(self._token()))
        candidates = [Candidate(str(r["id"]), str(r["categoryName"])) for r in rows]
        folded = fold(said)
        hint = next((v for k, v in _CATEGORY_SYNONYMS.items() if k in folded.split() or k == folded), None)
        res = pick(hint or said, candidates)
        if not res.ok and hint:
            res = pick(said, candidates)
        return res

    # ── people ──
    async def _all_people(self, kind: Literal["deposant", "client"]) -> list[dict[str, Any]]:
        async def load() -> list[dict[str, Any]]:
            url = "/co-clients" if kind == "deposant" else "/clients"
            out: list[dict[str, Any]] = []
            for page in range(1, 4):  # up to 300 people is plenty for the fuzzy fallback
                data = await self._api.list_page(self._token(), url, page)
                out.extend(data.get("data", []))
                if page >= int(data.get("meta", {}).get("totalPages", 1)):
                    break
            return out

        cache = self._deposants if kind == "deposant" else self._clients
        return await cache.get(load)

    async def person(self, kind: Literal["deposant", "client"], said: str) -> Resolution:
        digits = _digits(said)
        rows: list[dict[str, Any]]
        if len(digits) >= 4:
            if kind == "deposant":
                rows = await self._api.search_deposants(self._token(), digits)
            else:
                rows = await self._api.search_clients(self._token(), digits)
            rows = [r for r in rows if digits in _digits(str(r.get("phone") or r.get("phoneNumber") or ""))]
            people = [Candidate(str(r["id"]), _person_label(r), r) for r in rows]
            if len(people) == 1:
                return Resolution("ok", people[0])
            if people:
                return Resolution("ambiguous", options=people[:4])
        if not is_arabic(said):
            found = (
                await self._api.search_deposants(self._token(), said)
                if kind == "deposant"
                else await self._api.search_clients(self._token(), said)
            )
            people = [Candidate(str(r["id"]), _person_label(r), r) for r in found]
            if len(people) == 1:
                return Resolution("ok", people[0])
            if people:
                res = pick(said, people)
                return res if res.status != "not_found" else Resolution("ambiguous", options=people[:4])
        everyone = [Candidate(str(r["id"]), _person_label(r), r) for r in await self._all_people(kind)]
        return pick(said, everyone)

    # ── products ──
    async def product(self, item: dict[str, str]) -> Resolution:
        if "ref" in item:
            ref = item["ref"]
            rows = await self._api.search_products(self._token(), ref, limit=5)
            exact = [r for r in rows if str(r.get("ref", "")).upper() == ref.upper()]
            if not exact:
                return Resolution("not_found", detail=ref)
            return self._on_sale(exact[0])
        query = item.get("query", "")
        rows = await self._api.search_products(self._token(), query, limit=10)
        if not rows:  # "boutique la poussette rouge": retry with its longest word
            longest = max(query.split(), key=len, default="")
            if len(longest) >= 4 and longest != query:
                rows = await self._api.search_products(self._token(), longest, limit=10)
        on_sale = [r for r in rows if r.get("status") == "EN_VENTE"]
        if not on_sale:
            return Resolution("not_found", detail=query)
        cands = [Candidate(str(r["id"]), f"{r.get('ref')} · {r.get('productName')}", r) for r in on_sale]
        if len(cands) == 1:
            return Resolution("ok", cands[0])
        res = pick(query, cands, key=lambda c: str(c.data.get("productName", "")))
        return res if res.status != "not_found" else Resolution("ambiguous", options=cands[:4])

    @staticmethod
    def _on_sale(row: dict[str, Any]) -> Resolution:
        cand = Candidate(str(row["id"]), f"{row.get('ref')} · {row.get('productName')}", row)
        if row.get("status") != "EN_VENTE":
            return Resolution("unavailable", cand, detail=str(row.get("status")))
        return Resolution("ok", cand)

    # ── contracts ──
    async def latest_contract(self, deposant_id: str) -> dict[str, Any] | None:
        overview = await self._api.deposant_overview(self._token(), deposant_id)
        contracts = overview.get("contracts") or []
        return dict(contracts[0]) if contracts else None
