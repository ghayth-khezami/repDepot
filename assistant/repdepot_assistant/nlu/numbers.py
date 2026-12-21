"""Spoken / written numbers in derja (Arabic script + Arabizi), French and English.

``find_numbers`` turns a token list into number spans:
  "khamsa w 3echrin alf"     → 25000 (has_thousand)   "ميتين و خمسين" → 250
  "deux cent cinquante"      → 250                    "55 863 578"    → 55 | 863 | 578
  "خمسة خمسة ثمنية"          → 5 | 5 | 8 (a unit after a unit starts a new number: digit-by-digit phones)
"""

from __future__ import annotations

from dataclasses import dataclass

from .text import Tok, variants


def _table(entries: dict[int | float, str]) -> dict[str, float]:
    out: dict[str, float] = {}
    for value, words in entries.items():
        for w in words.split():
            out[w] = float(value)
    return out


# Values; the folding of text.fold applies (ة→ه, أ→ا…), so entries are written folded.
_WORDS = _table(
    {
        0: "zero sifr صفر",
        1: "un une one wahed wa7ed waahed wahda wa7da واحد واحده وحده",
        2: "deux two zouz zoz jouj zouj زوز اثنين ثنين ثنان",
        3: "trois three tletha tleta thletha tlatha tleth ثلاثه تلاثه ثلاث تلاث",
        4: "quatre four arb3a arba3a rab3a arbaa اربعه اربع",
        5: "cinq five khamsa khamssa 5amsa 5amssa خمسه خمس",
        6: "six sitta setta sette سته سته",
        7: "sept seven sab3a seb3a saba3 سبعه سبع",
        8: "huit eight thmanya tmanya thmenya tmenya ثمنيه ثمانيه تمنيه ثمانه",
        9: "neuf nine tes3a tis3a tesaa تسعه تسع",
        10: "dix ten 3ashra 3achra 3ochra achra عشره عشر",
        11: "onze eleven hdach 7dach 7ach حداش احداش",
        12: "douze twelve tnach thnach طناش اثناش",
        13: "treize thirteen tlattach tletach تلطاش ثلطاش تلاطاش",
        14: "quatorze fourteen arba3tach arbatach اربعطاش",
        15: "quinze fifteen khmastach 5mastach خمسطاش",
        16: "seize sixteen sittach settach سطاش",
        17: "seventeen sba3tach sbatach سبعطاش",
        18: "eighteen thmantach tmantach thmentach ثمنطاش ثمانطاش تمنطاش",
        19: "nineteen tsa3tach tsatach تسعطاش",
        20: "vingt twenty 3echrin 3ichrin 3achrin ichrin عشرين",
        30: "trente thirty tletin tlethin tlatin ثلاثين تلاثين",
        40: "quarante forty arb3in arbain اربعين",
        50: "cinquante fifty khamsin 5amsin خمسين",
        60: "soixante sixty settin sittin ستين",
        70: "septante seventy sab3in seb3in سبعين",
        80: "huitante eighty thmanin tmanin ثمانين ثمنين",
        90: "nonante ninety tes3in tis3in تسعين",
        100: "mia miya meya مية ميه مائه ماية",
        200: "mitin mitine miten ميتين مايتين متين ميتن متن",  # "متن": Whisper's spelling of "mitin"
        300: "tletmia thletmia تلاثميه ثلاثميه تلاثمية ثلاثمية",
        400: "arb3amia rob3mia ربعميه اربعميه",
        500: "khamsmia 5amsmia خمسميه",
        600: "settmia sittmia ستميه",
        700: "sab3mia seb3mia سبعميه",
        800: "thmanmia tmanmia thmenmia tmenmia ثمنميه تمنميه ثمانميه",
        900: "tes3mia tis3mia تسعميه",
        2000: "alfin alfine الفين",
    }
)
# French compounds written with or without hyphens ("soixante-dix", "quatre vingt dix").
_PHRASES: dict[tuple[str, ...], float] = {
    ("soixante", "dix"): 70,
    ("soixante", "et", "onze"): 71,
    ("quatre", "vingt"): 80,
    ("quatre", "vingts"): 80,
    ("quatre", "vingt", "dix"): 90,
}
_MULT_HUNDRED = frozenset({"cent", "cents", "hundred", "hundreds"})
_MULT_THOUSAND = frozenset({"mille", "milles", "thousand", "thousands", "alf", "elf", "alef", "الف", "الاف", "ءالاف"})
_CONNECTORS = frozenset({"و", "w", "wa", "we", "ou", "et", "and"})
_HALF = frozenset({"nos", "nes", "nass", "nous", "نص", "نصف", "demi", "demie", "half"})
_DINAR = frozenset(
    {"dinar", "dinars", "dt", "tnd", "د", "دينار", "دنانير", "دينارات", "دت", "دينارا", "dinaret", "dnanir"}
)


def _magnitude(value: float) -> int:
    if value < 10:
        return 0
    if value < 100:
        return 1
    if value < 1000:
        return 2
    return 3


def _word_value(tok: Tok) -> float | None:
    if tok.is_digits:
        return float(tok.norm)
    for v in variants(tok.norm):
        if v in _WORDS:
            return _WORDS[v]
    try:  # "25.5"
        return float(tok.norm) if any(c.isdigit() for c in tok.norm) else None
    except ValueError:
        return None


def _starts_with_connector(tok: Tok) -> tuple[bool, str]:
    """Arabic "و" glued to the next word: "وعشرين" → (True, "عشرين")."""
    if tok.norm.startswith("و") and tok.norm not in _WORDS and len(tok.norm) > 2 and tok.norm[1:] in _WORDS:
        return True, tok.norm[1:]
    return False, tok.norm


@dataclass(frozen=True, slots=True)
class NumberSpan:
    start: int  # token index (inclusive)
    end: int  # token index (exclusive)
    value: float
    has_thousand: bool
    digit_text: str  # digits as dictated ("55", "863") for phone / RIB assembly
    dinar: bool = False  # followed by "dinar"

    @property
    def is_integer(self) -> bool:
        return self.value == int(self.value)


def _is_mult_thousand(norm: str) -> bool:
    return any(v in _MULT_THOUSAND for v in variants(norm))


_PHRASES_BY_LENGTH = sorted(_PHRASES.items(), key=lambda kv: -len(kv[0]))


def _phrase_at(tokens: list[Tok], i: int) -> tuple[float, int] | None:
    for phrase, value in _PHRASES_BY_LENGTH:
        if tuple(t.norm for t in tokens[i : i + len(phrase)]) == phrase:
            return value, len(phrase)
    return None


def _is_dinar(tok: Tok) -> bool:
    return any(v in _DINAR for v in variants(tok.norm))


def find_numbers(tokens: list[Tok]) -> list[NumberSpan]:
    spans: list[NumberSpan] = []
    n = len(tokens)
    i = 0
    while i < n:
        span = _read_number(tokens, i)
        if span is None:
            i += 1
            continue
        spans.append(span)
        i = span.end
    return spans


def _read_number(tokens: list[Tok], start: int) -> NumberSpan | None:
    """Longest number starting at ``start`` (None if the token is not a number)."""
    n = len(tokens)
    i = start
    total = current = 0.0
    last_mag = 99  # magnitude of the last added part: a new part must be smaller to join
    has_thousand = connector = last_digits = False
    end = start  # exclusive end of the last token that belongs to the number
    while i < n:
        tok = tokens[i]
        started = end > start
        glued, norm = _starts_with_connector(tok)

        if started and not connector and (tok.norm in _CONNECTORS or glued):
            if tok.norm in _CONNECTORS:  # "w" / "و" / "et": only joins if a number word follows
                connector = True
                i += 1
                continue
            connector = True  # "وعشرين": the connector is glued, read the rest of the word
        phrase = None if glued else _phrase_at(tokens, i)
        if phrase is not None:
            value, width = phrase
        elif started and norm in _HALF:
            current += 0.5
            last_mag, connector, i = -1, False, i + 1
            end = i
            continue
        elif norm in _MULT_HUNDRED and not glued:
            if started and current >= 100:
                break  # "huit cent dix huit | cent vingt quatre": a second hundred starts a new number
            current = (current or 1) * 100  # "cent" alone opens a number too ("cent vingt quatre")
            last_mag, connector, i = 2, False, i + 1
            end = i
            continue
        elif started and _is_mult_thousand(norm):
            total += (current or 1) * 1000
            current, last_mag, has_thousand, connector, i = 0, 3, True, False, i + 1
            end = i
            continue
        else:
            if not started and _is_mult_thousand(norm) and _word_value(tok) is None:
                total, last_mag, has_thousand = 1000.0, 3, True  # "mille" / "alf" alone = 1000
                i += 1
                end = i
                continue
            word_value = _WORDS.get(norm) if glued else _word_value(tok)
            if word_value is None:
                break
            value, width = word_value, 1
        mag = _magnitude(value)
        if started and not (mag < last_mag or (connector and last_mag == 0 and mag == 1)):
            break  # "cinq huit" / "55 863": a new number starts here
        if started and last_digits and tok.is_digits:
            break  # "216 22": numbers written in digits are already complete
        current += value
        last_mag, connector = mag, False
        last_digits = tok.is_digits or tok.norm.lstrip("+").isdigit()
        i += width
        end = i
    if end == start:
        return None
    value = total + current
    single = tokens[start] if end - start == 1 else None
    if single is not None and single.is_digits:
        digit_text = single.norm  # keeps leading zeros ("05")
    elif value == int(value):
        digit_text = str(int(value))
    else:
        digit_text = ""
    dinar = end < n and _is_dinar(tokens[end])
    return NumberSpan(start, end, value, has_thousand, digit_text, dinar)


def as_amount(span: NumberSpan) -> float:
    """Prices: Tunisians say "25 alf" / "vingt mille" for 25 dinars (thousands of millimes)."""
    if span.has_thousand and not span.dinar and span.value >= 1000:
        return round(span.value / 1000, 3)
    return round(span.value, 3)


def phone_from(spans: list[NumberSpan], tokens: list[Tok]) -> tuple[str, NumberSpan, NumberSpan] | None:
    """8 digits dictated in groups ("55 863 578", "cinquante-cinq…", "خمسة خمسة…"); +216 / 00216 dropped."""
    for a in range(len(spans)):
        if spans[a].digit_text in {"216", "00216"} and a + 1 < len(spans):
            continue  # country code: the number starts with the next group
        digits = ""
        for b in range(a, len(spans)):
            if b > a and not _adjacent(spans[b - 1], spans[b], tokens):
                break
            piece = spans[b].digit_text
            if not piece:
                break
            digits += piece
            if len(digits) == 8:
                return digits, spans[a], spans[b]
            if len(digits) > 8:
                break
    return None


def _adjacent(left: NumberSpan, right: NumberSpan, tokens: list[Tok]) -> bool:
    """Next group right after, or after one separator ("55, 863", "55-863")."""
    gap = right.start - left.end
    return gap == 0 or (gap == 1 and tokens[left.end].is_sep)
