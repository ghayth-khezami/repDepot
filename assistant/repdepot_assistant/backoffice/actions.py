"""Runs a confirmed intent against the API and says what to show next (page, refreshed lists)."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Any
from urllib.parse import urlencode

from ..dialogue.messages import say
from ..nlu.text import Lang
from .client import Backoffice
from .resolver import Candidate, Resolver


@dataclass(slots=True)
class ActionResult:
    message: str
    navigate: str | None = None
    # RTK Query tags the back office refetches (lists stay in sync without a reload)
    refresh: list[str] = field(default_factory=list)


def _page(path: str, **params: str) -> str:
    return f"{path}?{urlencode(params)}" if params else path


def _name(slots: dict[str, Any]) -> str:
    return f"{slots.get('first_name', '')} {slots.get('last_name', '')}".strip()


async def execute(
    intent: str,
    slots: dict[str, Any],
    resolved: dict[str, Any],
    *,
    api: Backoffice,
    resolver: Resolver,
    token: str,
    lang: Lang,
) -> ActionResult:
    if intent == "create_client":
        await api.create_client(
            token,
            {
                "firstName": slots["first_name"],
                "lastName": slots["last_name"],
                "phoneNumber": slots["phone"],
                "address": slots["address"],
                "email": slots["email"],
            },
        )
        resolver.invalidate()
        return ActionResult(
            say("done_create_client", lang, name=_name(slots)),
            navigate=_page("/clients", search=slots["phone"]),
            refresh=["Client"],
        )

    if intent == "create_deposant":
        body: dict[str, Any] = {
            "firstName": slots["first_name"],
            "lastName": slots["last_name"],
            "phoneNumber": slots["phone"],
            "address": slots["address"],
        }
        if slots.get("gender"):
            body["gender"] = slots["gender"]
        if slots.get("email"):
            body["email"] = slots["email"]
        if slots.get("rib"):
            body["RIB"] = slots["rib"]
        created = await api.create_deposant(token, body)
        resolver.invalidate()
        return ActionResult(
            say("done_create_deposant", lang, name=_name(slots), number=created.get("number", "—")),
            navigate=_page("/depots/nouveau", search=slots["phone"]),
            refresh=["CoClient"],
        )

    if intent == "create_product":
        category: Candidate = resolved["category"]
        owner = resolved["owner"]
        if isinstance(owner, Candidate):  # a déposant's article → goes on a contract (D-x-y ref)
            item = {
                "name": slots["name"],
                "price": slots["price"],
                "commissionPercent": int(slots.get("commission") or 25),
                "categoryId": category.id,
            }
            contract = resolved.get("contract")
            if contract:
                result = await api.add_contract_items(token, contract["id"], [item])
            else:
                result = await api.create_contract(
                    token, {"deposantId": owner.id, "durationMonths": 3, "items": [item]}
                )
            items = [i for i in result.get("items", []) if i.get("name") == slots["name"]]
            ref = str(items[-1]["ref"]) if items else "—"
            return ActionResult(
                say("done_create_product", lang, name=slots["name"], ref=ref),
                navigate=_page("/products", search=ref) if items else "/products",
                refresh=["Product", "CoClient"],
            )
        created = await api.create_product(
            token,
            {
                "productName": slots["name"],
                "PrixVente": slots["price"],
                "PrixAchat": slots.get("purchase_price") or 0,
                "isDepot": False,
                "categoryId": category.id,
                "categoryIds": [category.id],
                "status": "EN_VENTE",
            },
        )
        return ActionResult(
            say("done_create_product", lang, name=slots["name"], ref=created.get("ref", "—")),
            navigate=_page("/products", edit=str(created["id"])),
            refresh=["Product"],
        )

    if intent == "create_order":
        client: Candidate = resolved["client"]
        products: list[Candidate] = resolved["products"]
        order_body: dict[str, Any] = {
            "productsNumber": len(products),
            "PrixVente": round(sum(float(p.data.get("PrixVente") or 0) for p in products), 3),
            "PrixAchat": round(sum(float(p.data.get("PrixAchat") or 0) for p in products), 3),
            "productIds": [p.id for p in products],
            "clientId": client.id,
            "adresseLivraison": client.data.get("address") or "",
            "status": "NOT_DELIVERED",
        }
        owner_id = next((p.data.get("coclientId") for p in products if p.data.get("coclientId")), None)
        if owner_id:
            order_body["coClientId"] = owner_id
        if slots.get("date") and slots["date"] != date.today().isoformat():
            order_body["date"] = slots["date"]
        await api.create_order(token, order_body)
        return ActionResult(
            say("done_create_order", lang, client=client.label, count=len(products)),
            navigate="/commands",
            refresh=["Command", "Product"],
        )

    if intent == "sell":
        products = resolved["products"]
        await api.sell_in_shop(token, [p.id for p in products], slots.get("date"))
        return ActionResult(say("done_sell", lang, count=len(products)), refresh=["Command", "Product"])

    raise ValueError(f"unknown intent {intent}")
