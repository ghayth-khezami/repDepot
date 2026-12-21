"""Text normalisation and tokenisation for Tunisian derja (Arabic script or Arabizi), French and English.

Every comparison in the NLU is done on ``Tok.norm``; values given back to the user (names, addresses)
come from ``Tok.raw`` so their original spelling is kept.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Literal

Lang = Literal["ar", "fr", "en"]

# Arabic letters with several written forms → one form (derja has no standard spelling).
_AR_FOLD = str.maketrans(
    {
        "أ": "ا",
        "إ": "ا",
        "آ": "ا",
        "ٱ": "ا",
        "ى": "ي",
        "ی": "ي",
        "ئ": "ي",
        "ؤ": "و",
        "ة": "ه",
        "ڨ": "ق",  # Tunisian "g" (ڨ / گ) is written ق by most transcribers
        "گ": "ق",
        "ڤ": "ف",
        "پ": "ب",
        "ک": "ك",
        "٠": "0",
        "١": "1",
        "٢": "2",
        "٣": "3",
        "٤": "4",
        "٥": "5",
        "٦": "6",
        "٧": "7",
        "٨": "8",
        "٩": "9",
        "۰": "0",
        "۱": "1",
        "۲": "2",
        "۳": "3",
        "۴": "4",
        "۵": "5",
        "۶": "6",
        "۷": "7",
        "۸": "8",
        "۹": "9",
        "،": ",",
        "؛": ";",
        "؟": "?",
        "ـ": "",  # tatweel
    }
)

_ARABIC_CHAR = re.compile(r"[\u0600-\u06ff]")
# Harakat, shadda, tatweel: not word characters for the regex engine, they would split a word in two.
_ARABIC_MARKS = re.compile(r"[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]")
# A word (letters, digits, and the inner characters of emails / refs / decimals) or a separator.
_TOKEN = re.compile(r"[\w@+]+(?:[.\-_/][\w@+]+)*|[,;:!?.%]")
_SEPARATORS = frozenset(",;:!?.")


def fold(text: str) -> str:
    """Lower-case, strip accents and Arabic diacritics, unify Arabic letter variants and digits."""
    text = unicodedata.normalize("NFKD", text.translate(_AR_FOLD))
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return text.lower().replace("’", "'").replace("ʼ", "'")


@dataclass(frozen=True, slots=True)
class Tok:
    raw: str
    norm: str
    index: int

    @property
    def is_sep(self) -> bool:
        return self.norm in _SEPARATORS

    @property
    def is_digits(self) -> bool:
        return self.norm.isdigit()


def tokenize(text: str) -> list[Tok]:
    """Splits on spaces, punctuation and French elisions (l'adresse → l, adresse)."""
    raw = _ARABIC_MARKS.sub("", text).replace("’", "'").replace("'", " ")
    out: list[Tok] = []
    for match in _TOKEN.finditer(raw):
        word = match.group(0)
        norm = fold(word)
        # "55.863.578" / "55-863-578" → digits stay together; a trailing dot is a separator.
        if norm and norm[-1] in ".-_/" and len(norm) > 1:
            norm = norm[:-1]
            word = word[:-1]
        out.append(Tok(raw=word, norm=norm, index=len(out)))
    return out


# Arabic clitics glued in front of a word: و (and), ال (the), ب (with), ل (to), ف (in)… tried longest first.
_AR_PREFIXES = ("وبال", "وال", "بال", "فال", "لل", "ال", "و", "ب", "ل", "ف")


def variants(norm: str) -> tuple[str, ...]:
    """The word itself, then the word without its Arabic clitic prefix(es)."""
    if not _ARABIC_CHAR.match(norm):
        return (norm,)
    out = [norm]
    for prefix in _AR_PREFIXES:
        if norm.startswith(prefix) and len(norm) - len(prefix) >= 2:
            out.append(norm[len(prefix) :])
    return tuple(dict.fromkeys(out))


def is_arabic(text: str) -> bool:
    return bool(_ARABIC_CHAR.search(text))


_FR_HINTS = frozenset(
    [
        "le",
        "la",
        "les",
        "un",
        "une",
        "des",
        "de",
        "du",
        "et",
        "pour",
        "avec",
        "dans",
        "sur",
        "ajoute",
        "ajouter",
        "ouvre",
        "ouvrir",
        "nouveau",
        "nouvelle",
        "client",
        "produit",
        "commande",
        "prix",
        "adresse",
        "nom",
        "prenom",
        "oui",
        "non",
        "annule",
        "annuler",
        "va",
        "aller",
        "affiche",
        "montre",
        "cherche",
        "je",
        "moi",
        "mon",
        "ma",
        "est",
        "c'est",
        "s'il",
        "plait",
        "merci",
    ]
)
_EN_HINTS = frozenset(
    [
        "the",
        "a",
        "an",
        "and",
        "for",
        "with",
        "in",
        "on",
        "add",
        "open",
        "new",
        "show",
        "go",
        "to",
        "customer",
        "product",
        "order",
        "price",
        "address",
        "name",
        "yes",
        "no",
        "cancel",
        "please",
        "find",
        "search",
        "my",
        "is",
        "it",
        "what",
        "can",
        "you",
    ]
)
# Arabizi (Tunisian written with Latin letters + digits for ع ح ق خ ء).
_ARABIZI = re.compile(r"\b[a-z]*[3795][a-z]+\b|\b[a-z]+[3795]\b")
_DERJA_LATIN = frozenset(
    [
        "zid",
        "zidli",
        "7el",
        "hel",
        "a3mel",
        "a3mli",
        "chnowa",
        "chnoua",
        "chneya",
        "nheb",
        "n7eb",
        "3andi",
        "famma",
        "barra",
        "behi",
        "ey",
        "eyh",
        "la",
        "mta3",
        "mte3",
        "esmou",
        "esmha",
        "noumrou",
        "wala",
        "w",
        "fi",
        "lel",
        "l",
        "mel",
        "9addech",
        "9adech",
        "kifeh",
        "win",
    ]
)


def detect_lang(text: str, previous: Lang = "fr") -> Lang:
    """Mostly Arabic script, or Arabizi → derja ("ar"); else French or English by function words.

    Whisper writes derja in Arabic letters and often French words in Latin ones: "أجوتي لي déposant" is
    derja, but "هرب des dépos ajoute un client" is French with one garbled word."""
    raw_words = re.findall(r"[\w']+", text)
    arabic = sum(1 for w in raw_words if is_arabic(w))
    if arabic and arabic * 2 >= len(raw_words) - arabic:
        return "ar"
    words = [fold(w) for w in raw_words if not is_arabic(w)]
    if not words:
        return previous
    derja = sum(1 for w in words if w in _DERJA_LATIN) + len(_ARABIZI.findall(fold(text)))
    fr = sum(1 for w in words if w in _FR_HINTS)
    en = sum(1 for w in words if w in _EN_HINTS)
    if derja and derja >= max(fr, en):
        return "ar"
    if fr == en == 0:
        return previous
    return "fr" if fr >= en else "en"


def join_raw(tokens: list[Tok]) -> str:
    """Original text of a token span, without leading/trailing separators."""
    words = [t.raw for t in tokens if not t.is_sep]
    return " ".join(words).strip()
