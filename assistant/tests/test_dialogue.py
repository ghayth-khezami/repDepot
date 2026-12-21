"""Whole conversations against a fake back office: ask → answer → confirm → write."""

from __future__ import annotations

from datetime import date
from typing import Any, Literal

import pytest

from repdepot_assistant.backoffice.actions import ActionResult
from repdepot_assistant.backoffice.client import BackofficeError
from repdepot_assistant.backoffice.resolver import Candidate, Resolution, pick
from repdepot_assistant.dialogue.manager import DialogueManager

TODAY = date(2026, 12, 12)


class FakeResolver:
    def __init__(self) -> None:
        self.categories = [
            Candidate("c1", "Puériculture"),
            Candidate("c2", "Vêtements"),
            Candidate("c3", "Éveil et jeux"),
        ]
        self.deposants = [
            Candidate("d1", "Fatma Trabelsi"),
            Candidate("d2", "Sarra Ben Ali"),
            Candidate("d3", "Sarra Gharbi"),
        ]
        self.clients = [Candidate("k1", "Ahmed Ben Salah", {"address": "Manouba"})]
        self.products = {
            "D-5-19": Candidate(
                "p1", "D-5-19 · Calendrier", {"PrixVente": 45, "status": "EN_VENTE", "coclientId": "d1"}
            ),
            "D-5-20": Candidate("p2", "D-5-20 · Peluche", {"PrixVente": 25, "status": "VENDU"}),
        }

    async def category(self, said: str) -> Resolution:
        return pick(said, self.categories)

    async def category_names(self) -> list[str]:
        return [c.label for c in self.categories]

    async def person(self, kind: Literal["deposant", "client"], said: str) -> Resolution:
        return pick(said, self.deposants if kind == "deposant" else self.clients)

    async def product(self, item: dict[str, str]) -> Resolution:
        cand = self.products.get(item.get("ref", ""))
        if cand is None:
            return Resolution("not_found")
        if cand.data["status"] != "EN_VENTE":
            return Resolution("unavailable", cand, detail=cand.data["status"])
        return Resolution("ok", cand)

    async def latest_contract(self, deposant_id: str) -> dict[str, Any] | None:
        return (
            {"id": "k", "contractNumber": "DV-2026-0024", "createdAt": "2026-12-12T09:00:00Z"}
            if deposant_id == "d1"
            else None
        )


class Recorder:
    def __init__(self, fail: str | None = None) -> None:
        self.calls: list[tuple[str, dict[str, Any], dict[str, Any]]] = []
        self.fail = fail

    async def __call__(self, intent: str, slots: dict[str, Any], resolved: dict[str, Any], lang: str) -> ActionResult:
        if self.fail:
            raise BackofficeError(409, self.fail)
        self.calls.append((intent, slots, resolved))
        return ActionResult(f"ok {intent}", navigate="/x", refresh=["Client"])


def manager(executor: Recorder | None = None) -> tuple[DialogueManager, Recorder]:
    rec = executor or Recorder()
    return DialogueManager(FakeResolver(), rec, today=lambda: TODAY), rec


async def test_create_client_asks_missing_fields_then_confirms() -> None:
    dm, rec = manager()
    r = await dm.handle_text("zid client esmou Ahmed Ben Salah noumrou 55 863 578")
    assert r.state == "asking" and r.expect == "address"
    assert r.lang == "ar"
    r = await dm.handle_text("ساكن في منوبة")
    assert r.expect == "email"
    r = await dm.handle_text("ahmed point bs arobase gmail point com")
    assert r.state == "confirming"
    assert "Ahmed Ben Salah" in r.text and "55 863 578" in r.text
    assert not rec.calls  # nothing written before the admin says yes
    r = await dm.handle_text("ey behi")
    assert r.state == "done" and r.navigate == "/x"
    intent, slots, _ = rec.calls[0]
    assert intent == "create_client"
    assert slots == {
        "first_name": "Ahmed",
        "last_name": "Ben Salah",
        "phone": "55863578",
        "address": "منوبة",
        "email": "ahmed.bs@gmail.com",
    }
    assert dm.draft is None


async def test_full_name_answer_fills_first_and_last_name() -> None:
    dm, _ = manager()
    r = await dm.handle_text("ajoute un client")
    assert r.expect == "first_name" and r.lang == "fr"
    r = await dm.handle_text("Sarra Ben Ali")
    assert r.expect == "phone"
    assert dm.draft and dm.draft.slots["last_name"] == "Ben Ali"


async def test_wrong_phone_is_explained_and_asked_again() -> None:
    dm, _ = manager()
    await dm.handle_text("ajoute un client Sarra Ben Ali")
    r = await dm.handle_text("55 863 57")
    assert r.expect == "phone"
    assert "8 chiffres" in r.text


async def test_correction_while_confirming_then_yes() -> None:
    dm, rec = manager()
    r = await dm.handle_text("zid produit poussette b 120 dinar mta3 Fatma fi categorie puériculture")
    assert r.state == "confirming"
    assert r.card and any(f["name"] == "contract" and f["value"] == "DV-2026-0024" for f in r.card["fields"])
    r = await dm.handle_text("le prix c'est 140 dinars")
    assert r.state == "confirming" and "140 DT" in r.text
    r = await dm.handle_text("oui")
    assert r.state == "done"
    _, slots, resolved = rec.calls[0]
    assert slots["price"] == 140 and slots["commission"] == 25
    assert resolved["owner"].id == "d1" and resolved["category"].id == "c1"
    assert resolved["contract"]["contractNumber"] == "DV-2026-0024"


async def test_shop_product_has_no_commission() -> None:
    dm, rec = manager()
    r = await dm.handle_text("nouveau produit body rouge khamsa w 3echrin alf boutique")
    assert r.expect == "category"
    r = await dm.handle_text("vêtements")
    assert r.state == "confirming"
    await dm.handle_choice("confirm")
    _, slots, resolved = rec.calls[0]
    assert slots["price"] == 25 and "commission" not in slots
    assert resolved["owner"] == {"shop": True}


async def test_ambiguous_deposant_asks_which_one() -> None:
    dm, _ = manager()
    r = await dm.handle_text("zid produit body b 20 dinar mta3 Sarra")
    assert r.state == "choosing" and r.options and len(r.options) == 2
    r = await dm.handle_text("الثانية")
    assert dm.draft and dm.draft.resolved["owner"].id == "d3"
    assert r.expect == "category"


async def test_unknown_category_lists_the_real_ones() -> None:
    dm, _ = manager()
    r = await dm.handle_text("zid produit body b 20 dinar boutique fi categorie voitures")
    assert r.expect == "category"
    assert "Puériculture" in r.text and "Vêtements" in r.text


async def test_order_by_refs_skips_sold_items() -> None:
    dm, rec = manager()
    r = await dm.handle_text("zid commande lel client Ahmed D-5-20")
    assert r.expect == "products" and "VENDU" in r.text
    r = await dm.handle_text("D-5-19")
    assert r.state == "confirming" and "45 DT" in str(r.card)
    await dm.handle_text("yes")
    intent, _, resolved = rec.calls[0]
    assert intent == "create_order" and [p.id for p in resolved["products"]] == ["p1"]


async def test_sell_in_shop_with_date() -> None:
    dm, rec = manager()
    r = await dm.handle_text("bi3t D 5 19 lbare7")
    assert r.state == "confirming"
    await dm.handle_text("ايه")
    assert rec.calls[0][1]["date"] == "2026-12-11"


async def test_cancel_drops_the_draft() -> None:
    dm, rec = manager()
    await dm.handle_text("zid client Ahmed")
    r = await dm.handle_text("بطّل")
    assert r.state == "idle" and dm.draft is None and not rec.calls


async def test_no_while_confirming_lets_the_admin_change_a_field() -> None:
    dm, rec = manager()
    await dm.handle_text("bi3t D-5-19")
    r = await dm.handle_text("non")
    assert r.state == "asking" and not rec.calls
    r = await dm.handle_text("hier")
    assert r.state == "confirming"


async def test_navigation_and_search() -> None:
    dm, _ = manager()
    r = await dm.handle_text("ouvre les commandes")
    assert r.navigate == "/commands" and r.state == "done"
    r = await dm.handle_text("lawej 3la client Ahmed")
    assert r.navigate == "/clients?search=Ahmed"


async def test_off_topic_is_refused() -> None:
    dm, rec = manager()
    r = await dm.handle_text("chnowa akla tounsiya bahya lyoum")
    assert r.state == "idle" and "Bébé Dépôt" in r.text and not rec.calls
    r = await dm.handle_text("what's the weather in Tunis")
    assert "Bébé Dépôt" in r.text


async def test_api_refusal_keeps_the_draft() -> None:
    dm, _ = manager(Recorder(fail="Email déjà utilisé"))
    await dm.handle_text("add a customer named John Smith phone 98818124 address Tunis email john at gmail dot com")
    r = await dm.handle_text("yes")
    assert "Email déjà utilisé" in r.text and dm.draft is not None


@pytest.mark.parametrize(
    ("text", "lang"),
    [("zid client", "ar"), ("ajoute un client", "fr"), ("add a customer", "en"), ("زيد كليان", "ar")],
)
async def test_reply_language_follows_the_admin(text: str, lang: str) -> None:
    dm, _ = manager()
    r = await dm.handle_text(text)
    assert r.lang == lang
