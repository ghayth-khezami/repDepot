"""Unit tests of the language layer: numbers, slots, intents, wake word, language detection."""

from __future__ import annotations

from datetime import date

import pytest

from repdepot_assistant.audio.wake import detect_wake
from repdepot_assistant.nlu.numbers import find_numbers
from repdepot_assistant.nlu.parser import parse
from repdepot_assistant.nlu.text import detect_lang, tokenize

TODAY = date(2026, 12, 12)


def values(text: str) -> list[float]:
    return [n.value for n in find_numbers(tokenize(text))]


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("خمسة و عشرين", [25]),
        ("mille cinq cents", [1500]),
        ("soixante dix", [70]),
        ("quatre vingt dix neuf", [99]),
        ("twenty five", [25]),
        ("tletha w 3echrin", [23]),
        ("ميتين", [200]),
        ("12 15", [12, 15]),
    ],
)
def test_numbers(text: str, expected: list[float]) -> None:
    assert values(text) == expected


@pytest.mark.parametrize(
    "text",
    ["98 818 124", "98818124", "+216 98 818 124", "٩٨٨١٨١٢٤", "ثمنية و تسعين تمنمية و ثمنطاش مية و اربعة و عشرين"],
)
def test_phone(text: str) -> None:
    p = parse(text, current_intent="create_client", expected="phone", today=TODAY)
    assert p.slots.get("phone") == "98818124"


@pytest.mark.parametrize(
    ("text", "intent", "slots"),
    [
        ("zid client jdid", "create_client", {}),
        ("ajoute un déposant Fatma Trabelsi", "create_deposant", {"first_name": "Fatma", "last_name": "Trabelsi"}),
        ("زيد برودوي بوسات ب 30 دينار", "create_product", {"price": 30.0}),
        ("ajoute un produit poussette prix 30 dinars déposant boutique", "create_product", {"owner": {"shop": True}}),
        ("bi3t D-5-19", "sell", {"products": [{"ref": "D-5-19"}]}),
        ("nouvelle commande client ahmed", "create_order", {"client": {"query": "ahmed"}}),
        ("ouvre les produits", "navigate", {"page": "/products"}),
        ("cherche sarra dans les déposants", "navigate", {"page": "/depots/nouveau", "query": "sarra"}),
        ("ابحث على سارة في الديبوزون", "navigate", {"query": "سارة"}),
    ],
)
def test_intents(text: str, intent: str, slots: dict[str, object]) -> None:
    p = parse(text, today=TODAY)
    assert p.intent == intent
    for key, value in slots.items():
        assert p.slots.get(key) == value


def test_answer_to_an_expected_field() -> None:
    p = parse("25 alf", current_intent="create_product", expected="price", today=TODAY)
    assert p.slots["price"] == 25.0
    p = parse("john at gmail dot com", current_intent="create_client", expected="email", today=TODAY)
    assert p.slots["email"] == "john@gmail.com"
    p = parse("70 %", current_intent="create_product", expected="commission", today=TODAY)
    assert p.errors.get("commission") == "commission_values"


def test_relative_date() -> None:
    p = parse("bi3t D-5-19 embare7", today=TODAY)
    assert p.slots["date"] == "2026-12-11"


@pytest.mark.parametrize(
    ("text", "lang"),
    [("زيد كليان", "ar"), ("zid client jdid", "ar"), ("ajoute un client", "fr"), ("add a customer", "en")],
)
def test_language(text: str, lang: str) -> None:
    assert detect_lang(text) == lang


@pytest.mark.parametrize(
    ("text", "rest"),
    [
        ("repDepot", ""),
        ("rep dépôt zid client", "zid client"),
        ("يا ريب ديبو زيد كليان", "زيد كليان"),
        ("hey rap debo ouvre les produits", "ouvre les produits"),
    ],
)
def test_wake_word(text: str, rest: str) -> None:
    found = detect_wake(text)
    assert found.detected and found.rest == rest


@pytest.mark.parametrize("text", ["reporter", "ربي", "dépôt", "عندي ديبو", "le dépôt de sarra", ""])
def test_not_the_wake_word(text: str) -> None:
    assert not detect_wake(text).detected


# Real transcripts from the admin's microphone (Whisper writes French words in Arabic letters).
@pytest.mark.parametrize(
    ("text", "intent", "slots"),
    [
        ("أجوتي لي déposant", "create_deposant", {}),
        (
            "اجتالي déposant إسمو غيث خزامي نمرو تلفون 25 232 232 و يسكن في باردو",
            "create_deposant",
            {"first_name": "غيث", "last_name": "خزامي", "phone": "25232232", "address": "باردو"},
        ),
        (
            "أجو تالي déposance غيث خزامي نمرو تاليفونا خمسة و عشرين ميتين و ثنين و ثلاثين ميتين و ثنين و ثلاثين"
            " و يسكن في باردو",
            "create_deposant",
            {"phone": "25232232", "address": "باردو"},
        ),
        ("باهي يلزمني لل page متاع ال commande de repDepot", "navigate", {"page": "/commands"}),
    ],
)
def test_real_transcripts(text: str, intent: str, slots: dict[str, object]) -> None:
    p = parse(text, today=TODAY)
    assert p.intent == intent
    for key, value in slots.items():
        assert p.slots.get(key) == value
