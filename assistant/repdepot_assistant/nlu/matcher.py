"""Finds lexicon phrases in a token list (exact on folded text, tolerant to small STT spelling errors)."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from rapidfuzz import fuzz

from .text import Tok, fold, tokenize, variants

# Latin words this long or longer may differ by a letter ("telefone", "categori"); Arabic spelling is
# already unified by ``fold`` and the clitic stripping, so it stays exact (short words collide too easily).
_FUZZY_MIN_LEN = 6
_FUZZY_SCORE = 86.0


@dataclass(frozen=True, slots=True)
class Match:
    label: str
    start: int  # token index (inclusive)
    end: int  # token index (exclusive)


def _phrase_tokens(phrase: str) -> tuple[str, ...]:
    return tuple(t.norm for t in tokenize(phrase) if not t.is_sep)


class PhraseMatcher:
    """Longest-match-first, non-overlapping search of labelled phrases."""

    def __init__(self, table: Mapping[str, Iterable[str]]) -> None:
        entries: list[tuple[tuple[str, ...], str]] = []
        for label, phrases in table.items():
            for phrase in phrases:
                toks = _phrase_tokens(phrase)
                if toks:
                    entries.append((toks, label))
        # longest phrases first so "nom de famille" wins over "nom"
        entries.sort(key=lambda e: -len(e[0]))
        self._entries = entries
        self._single: dict[str, str] = {}
        for toks, label in entries:
            if len(toks) == 1:
                self._single.setdefault(toks[0], label)
        self._fuzzy_vocab = [w for w in self._single if len(w) >= _FUZZY_MIN_LEN and w.isascii()]

    def _token_label(self, tok: Tok) -> str | None:
        for v in variants(tok.norm):
            if v in self._single:
                return self._single[v]
        if len(tok.norm) >= _FUZZY_MIN_LEN and tok.norm.isascii() and not tok.is_digits:
            best, best_score = None, 0.0
            for w in self._fuzzy_vocab:
                score = fuzz.ratio(tok.norm, w)
                if score > best_score:
                    best, best_score = w, score
            if best is not None and best_score >= _FUZZY_SCORE:
                return self._single[best]
        return None

    def _match_at(self, tokens: list[Tok], i: int) -> Match | None:
        for toks, label in self._entries:
            k = len(toks)
            if k == 1:
                break  # multi-word entries come first; single words are looked up below
            window = tokens[i : i + k]
            if len(window) == k and all(
                any(v == want for v in variants(t.norm)) for t, want in zip(window, toks, strict=True)
            ):
                return Match(label, i, i + k)
        single = self._token_label(tokens[i])
        return Match(single, i, i + 1) if single else None

    def find(self, tokens: list[Tok], start: int = 0, end: int | None = None) -> list[Match]:
        out: list[Match] = []
        i = start
        stop = len(tokens) if end is None else end
        while i < stop:
            if tokens[i].is_sep:
                i += 1
                continue
            m = self._match_at(tokens, i)
            if m and m.end <= stop:
                out.append(m)
                i = m.end
            else:
                i += 1
        return out

    def labels(self, tokens: list[Tok]) -> set[str]:
        return {m.label for m in self.find(tokens)}

    def matches_whole(self, text: str) -> str | None:
        """Label if the whole text (ignoring punctuation) is one phrase of the table."""
        toks = [t for t in tokenize(text) if not t.is_sep]
        if not toks:
            return None
        found = self.find(toks)
        if len(found) == 1 and found[0].start == 0 and found[0].end == len(toks):
            return found[0].label
        return None


def contains_phrase(text: str, phrases: Iterable[str]) -> bool:
    folded = f" {fold(text)} "
    return any(f" {fold(p)} " in folded for p in phrases)
