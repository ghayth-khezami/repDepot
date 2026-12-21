"""Value extractors: one function per field type, all working on the same token list.

They never guess silently: a value is returned only when it is well-formed (8-digit phone, 20-digit RIB,
valid email, allowed commission…); a malformed attempt is reported as an error code so the assistant can
say exactly what is wrong ("le téléphone doit avoir 8 chiffres").
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date
from typing import Any

from . import lexicon as lx
from .dates import find_date
from .matcher import PhraseMatcher
from .numbers import NumberSpan, as_amount, find_numbers, phone_from
from .text import Tok, is_arabic, join_raw, variants

COMMISSION_VALUES = (5, 10, 15, 20, 25, 30, 35, 40, 45, 50)

_EMAIL = re.compile(r"^[\w.+\-]+@[\w\-]+(\.[\w\-]+)+$", re.ASCII)
_AT = frozenset(lx.words("arobase|at|@|ات|اروباز|arobaz|arroba"))
_DOT = frozenset(lx.words("point|dot|نقطه|no9ta|pwan|بوان"))
_DASH = frozenset(lx.words("tiret|dash|تيري"))
_UNDERSCORE = frozenset(lx.words("underscore|tiret bas|اندرسكور"))
_PERCENT = frozenset(lx.words("%|pourcent|pour cent|percent|بالميه|fil mia|bel mia|في الميه"))
_REF_LETTERS = {"d": "D", "دي": "D", "di": "D", "de": "D", "p": "P", "بي": "P", "pe": "P"}

_SHOP = PhraseMatcher({"shop": lx.SHOP_OWNER})
_GENDER = PhraseMatcher({"F": lx.GENDER_F, "M": lx.GENDER_M})


@dataclass
class Extraction:
    values: dict[str, Any] = field(default_factory=dict)
    errors: dict[str, str] = field(default_factory=dict)
    used: set[int] = field(default_factory=set)  # token indexes that became a value

    def set(self, name: str, value: Any, start: int, end: int) -> None:
        if name not in self.values:
            self.values[name] = value
            self.used.update(range(start, end))
            self.errors.pop(name, None)

    def error(self, name: str, code: str) -> None:
        if name not in self.values:
            self.errors.setdefault(name, code)


# ─────────────────────────────── helpers ───────────────────────────────


def _strip(tokens: list[Tok]) -> list[Tok]:
    """Drops separators, fillers and connectors at both ends of a value ("c'est …", "… w")."""
    toks = [t for t in tokens if not t.is_sep]
    while toks and (toks[0].norm in lx.FILLERS):
        toks = toks[1:]
    while toks and (toks[-1].norm in lx.TRAILING_CONNECTORS or toks[-1].norm in lx.FILLERS):
        toks = toks[:-1]
    return toks


def nice_name(text: str) -> str:
    """ "ahmed ben salah" → "Ahmed Ben Salah" (Arabic script kept as said)."""
    text = " ".join(text.split())
    if is_arabic(text):
        return text
    return " ".join(w[:1].upper() + w[1:] for w in text.split())


def _number_spans(tokens: list[Tok], used: set[int]) -> list[NumberSpan]:
    return [s for s in find_numbers(tokens) if not used.intersection(range(s.start, s.end))]


# ─────────────────────────────── typed extractors ───────────────────────────────


def extract_phone(tokens: list[Tok], ex: Extraction, name: str = "phone") -> None:
    spans = _number_spans(tokens, ex.used)
    found = phone_from(spans, tokens)
    if found:
        digits, first, last = found
        ex.set(name, digits, first.start, last.end)
        return
    # a lone long number that is not 8 digits: say so instead of guessing
    for s in spans:
        if 5 <= len(s.digit_text) <= 12 and len(s.digit_text) != 8 and len(s.digit_text) != 20:
            ex.error(name, "phone_digits")


def extract_rib(tokens: list[Tok], ex: Extraction) -> None:
    spans = _number_spans(tokens, ex.used)
    for a in range(len(spans)):
        digits = ""
        for b in range(a, len(spans)):
            if b > a and spans[b].start - spans[b - 1].end > 1:
                break
            digits += spans[b].digit_text
            if len(digits) == 20:
                ex.set("rib", digits, spans[a].start, spans[b].end)
                return
            if len(digits) > 20:
                break


def _email_piece(t: Tok) -> str | None:
    if t.norm in _AT:
        return "@"
    if t.norm in _DOT:
        return "."
    if t.norm in _DASH:
        return "-"
    if t.norm in _UNDERSCORE:
        return "_"
    if t.norm.isascii() and re.fullmatch(r"[\w.+\-]+", t.norm) and not t.is_sep:
        return t.norm
    return None


def extract_email(tokens: list[Tok], ex: Extraction) -> None:
    for t in tokens:
        if "@" in t.norm and _EMAIL.match(t.norm):
            ex.set("email", t.norm, t.index, t.index + 1)
            return
    # spoken: "sarra point ben arobase gmail point com"
    at = next((i for i, t in enumerate(tokens) if t.norm in _AT and 0 < i < len(tokens) - 1), None)
    if at is None:
        return
    cue_words = set(lx.FIELD_CUES["email"]) | lx.FILLERS
    left = at
    # local part: words joined by point / tiret / underscore
    while left > 0:
        prev = tokens[left - 1]
        piece = _email_piece(prev)
        if piece is None or prev.norm in cue_words:
            break
        left -= 1
        before = tokens[left - 1] if left > 0 else None
        if piece not in {".", "-", "_"} and (before is None or _email_piece(before) not in {".", "-", "_"}):
            break  # one word, not glued to a previous one by a separator word
    # domain: word (point word)+
    right = at + 1
    if right < len(tokens) and _email_piece(tokens[right]) not in {None, "@", ".", "-", "_"}:
        right += 1
        while (
            right + 1 < len(tokens)
            and _email_piece(tokens[right]) == "."
            and _email_piece(tokens[right + 1])
            not in {
                None,
                "@",
                ".",
            }
        ):
            right += 2
    candidate = "".join(_email_piece(t) or "" for t in tokens[left:right])
    if _EMAIL.match(candidate):
        ex.set("email", candidate, left, right)
    else:
        ex.error("email", "email_invalid")


def extract_percent(tokens: list[Tok], ex: Extraction) -> None:
    for s in _number_spans(tokens, ex.used):
        nxt = tokens[s.end] if s.end < len(tokens) else None
        follows = nxt is not None and any(v in _PERCENT for v in variants(nxt.norm))
        glued = tokens[s.start].norm.endswith("%")
        if follows or glued:
            value = int(s.value)
            if value in COMMISSION_VALUES:
                ex.set("commission", value, s.start, s.end + (1 if follows else 0))
            else:
                ex.error("commission", "commission_values")
            return


def extract_amount(tokens: list[Tok], ex: Extraction, name: str, *, loose: bool = False) -> None:
    """A price: a number followed by "dinar" / said in thousands; ``loose`` accepts any number."""
    for s in _number_spans(tokens, ex.used):
        if s.dinar or s.has_thousand or loose:
            amount = as_amount(s)
            if amount <= 0:
                ex.error(name, "amount_invalid")
                return
            ex.set(name, amount, s.start, s.end + (1 if s.dinar else 0))
            return


def extract_date(tokens: list[Tok], ex: Extraction, today: date) -> None:
    found = find_date(tokens, today)
    if found:
        d, start, end = found
        ex.set("date", d.isoformat(), start, end)


def extract_refs(tokens: list[Tok], ex: Extraction) -> list[str]:
    """Product refs: "D-5-19", "d 5 19", "دي خمسة تسعطاش", "P-00012"."""
    refs: list[str] = []
    used: set[int] = set()
    for t in tokens:
        m = re.fullmatch(r"([dp])-?(\d{1,6})(?:-(\d{1,4}))?", t.norm)
        if m:
            letter, a, b = m.group(1).upper(), m.group(2), m.group(3)
            if letter == "D" and b:
                refs.append(f"D-{int(a)}-{int(b):02d}")
                used.add(t.index)
            elif letter == "P" and not b:
                refs.append(f"P-{int(a):05d}")
                used.add(t.index)
    spans = find_numbers(tokens)
    by_start = {s.start: s for s in spans}
    for t in tokens:
        letter = _REF_LETTERS.get(t.norm)
        if not letter or t.index in used:
            continue
        first = by_start.get(t.index + 1)
        if first is None or not first.is_integer:
            continue
        if letter == "D":
            second = by_start.get(first.end) or (
                by_start.get(first.end + 1)
                if first.end < len(tokens) and tokens[first.end].norm in {"-", "tiret"}
                else None
            )
            if second is not None and second.is_integer:
                refs.append(f"D-{int(first.value)}-{int(second.value):02d}")
                used.update(range(t.index, second.end))
        else:
            refs.append(f"P-{int(first.value):05d}")
            used.update(range(t.index, first.end))
    ex.used.update(used)
    return list(dict.fromkeys(refs))


def parse_gender(tokens: list[Tok]) -> str | None:
    toks = [t for t in tokens if not t.is_sep]
    if len(toks) == 1 and toks[0].norm in {"f", "m"}:
        return toks[0].norm.upper()
    labels = {m.label for m in _GENDER.find(toks) if len(toks[m.start].norm) > 1}
    return labels.pop() if len(labels) == 1 else None


def extract_gender(tokens: list[Tok], ex: Extraction) -> None:
    """ "mra" / "madame" / "rajel" anywhere in a déposant sentence (one-letter answers only when asked)."""
    found = [m for m in _GENDER.find(tokens) if len(tokens[m.start].norm) > 1 and m.start not in ex.used]
    if len({m.label for m in found}) == 1:
        ex.set("gender", found[0].label, found[0].start, found[0].end)


def extract_shop_owner(tokens: list[Tok], ex: Extraction) -> None:
    """ "boutique" / "متاعنا" anywhere in a product sentence = the shop's own article."""
    found = [m for m in _SHOP.find(tokens) if m.start not in ex.used]
    if found:
        ex.set("owner", {"shop": True}, found[0].start, found[0].end)


def parse_owner(tokens: list[Tok]) -> dict[str, Any] | None:
    toks = _strip(tokens)
    if not toks:
        return None
    if _SHOP.find(toks):
        return {"shop": True}
    text = join_raw(toks)
    return {"query": text} if len(text) >= 2 else None


def parse_text(tokens: list[Tok], min_len: int = 2) -> str | None:
    toks = _strip(tokens)
    text = join_raw(toks)
    return text if len(text) >= min_len else None


def split_full_name(tokens: list[Tok]) -> tuple[str | None, str | None]:
    toks = _strip(tokens)
    if not toks:
        return None, None
    if len(toks) == 1:
        return nice_name(toks[0].raw), None
    return nice_name(toks[0].raw), nice_name(join_raw(toks[1:]))
