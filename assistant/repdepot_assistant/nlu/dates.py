"""Past dates said in derja / French / English: "lyoum", "hier", "awel embare7", "5 décembre", "5/12"."""

from __future__ import annotations

import re
from datetime import date, timedelta

from .numbers import find_numbers
from .text import Tok, variants

_RELATIVE: dict[tuple[str, ...], int] = {
    ("aujourd", "hui"): 0,
    ("today",): 0,
    ("lyoum",): 0,
    ("elyoum",): 0,
    ("ليوم",): 0,
    ("اليوم",): 0,
    ("hier",): 1,
    ("yesterday",): 1,
    ("embare7",): 1,
    ("lbare7",): 1,
    ("bare7",): 1,
    ("lbere7",): 1,
    ("البارح",): 1,
    ("امبارح",): 1,
    ("بارح",): 1,
    ("avant", "hier"): 2,
    ("day", "before", "yesterday"): 2,
    ("awel", "embare7"): 2,
    ("awel", "lbare7"): 2,
    ("اول", "البارح"): 2,
    ("اول", "امبارح"): 2,
}
_RELATIVE_SORTED = sorted(_RELATIVE.items(), key=lambda kv: -len(kv[0]))

_MONTHS: dict[str, int] = {}
for _num, _names in enumerate(
    [
        "janvier january jan جانفي janfi yanayir يناير",
        "fevrier february feb فيفري fivri فبراير",
        "mars march mar مارس",
        "avril april apr افريل afril ابريل",
        "mai may ماي",
        "juin june jun جوان jouan يونيو",
        "juillet july jul جويليه جويلية juilet يوليو",
        "aout august aug اوت out اغسطس",
        "septembre september sep sept سبتمبر",
        "octobre october oct اكتوبر",
        "novembre november nov نوفمبر",
        "decembre december dec ديسمبر",
    ],
    start=1,
):
    for _w in _names.split():
        _MONTHS[_w] = _num

_SLASH_DATE = re.compile(r"^(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?$")


def _past(day: int, month: int, year: int | None, today: date) -> date | None:
    try:
        d = date(year if year is not None else today.year, month, day)
    except ValueError:
        return None
    if year is None and d > today:
        d = d.replace(year=d.year - 1)
    return d


def find_date(tokens: list[Tok], today: date) -> tuple[date, int, int] | None:
    """(date, start, end) of the first date expression, or None."""
    norms = [t.norm for t in tokens]
    for i in range(len(tokens)):
        for phrase, days in _RELATIVE_SORTED:
            window = norms[i : i + len(phrase)]
            if len(window) == len(phrase) and all(p in variants(n) for n, p in zip(window, phrase, strict=True)):
                return today - timedelta(days=days), i, i + len(phrase)
        m = _SLASH_DATE.match(norms[i])
        if m:
            year = int(m.group(3)) if m.group(3) else None
            if year is not None and year < 100:
                year += 2000
            d = _past(int(m.group(1)), int(m.group(2)), year, today)
            if d:
                return d, i, i + 1
    # "<day> <month> [year]" — the day may be a word ("cinq décembre", "خمسة ديسمبر")
    for span in find_numbers(tokens):
        if span.end < len(tokens) and span.value == int(span.value) and 1 <= span.value <= 31:
            month = next((_MONTHS[v] for v in variants(norms[span.end]) if v in _MONTHS), None)
            if month:
                year = None
                end = span.end + 1
                if end < len(tokens) and tokens[end].is_digits and len(tokens[end].norm) == 4:
                    year, end = int(tokens[end].norm), end + 1
                d = _past(int(span.value), month, year, today)
                if d:
                    return d, span.start, end
    return None
