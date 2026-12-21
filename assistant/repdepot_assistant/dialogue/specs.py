"""What the assistant can do: every intent, its fields, which are required, and in which order to ask.

Adding a capability = one ``IntentSpec`` here + its prompts in ``messages.py`` + its call in
``backoffice/actions.py``. The parser, the dialogue and the confirmation card follow automatically.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any

Slots = Mapping[str, Any]


@dataclass(frozen=True, slots=True)
class SlotSpec:
    name: str
    required: bool | Callable[[Slots], bool] = True
    # entity fields are looked up in the back office (category, déposant, client, products)
    resolve: bool = False
    # value used when the field is optional and not given (shown on the confirmation card)
    default: Callable[[Slots], Any] | None = None

    def is_required(self, slots: Slots) -> bool:
        return self.required(slots) if callable(self.required) else self.required


@dataclass(frozen=True, slots=True)
class IntentSpec:
    name: str
    slots: tuple[SlotSpec, ...]
    # field filled by the words right after the command ("zid client Ahmed Ben Salah" → full_name)
    head: str | None = None
    # writes to the back office → always shown and confirmed by the admin first
    mutating: bool = True
    entity: str = ""
    extra_fields: frozenset[str] = field(default_factory=frozenset)

    @property
    def fields(self) -> frozenset[str]:
        return frozenset(s.name for s in self.slots) | self.extra_fields

    def slot(self, name: str) -> SlotSpec | None:
        return next((s for s in self.slots if s.name == name), None)

    def missing(self, values: Slots) -> list[str]:
        return [s.name for s in self.slots if s.is_required(values) and values.get(s.name) in (None, "", [])]


def _is_deposant_article(slots: Slots) -> bool:
    owner = slots.get("owner")
    return isinstance(owner, dict) and not owner.get("shop")


INTENTS: dict[str, IntentSpec] = {
    spec.name: spec
    for spec in (
        IntentSpec(
            "create_client",
            entity="client",
            head="full_name",
            slots=(
                SlotSpec("first_name"),
                SlotSpec("last_name"),
                SlotSpec("phone"),
                SlotSpec("address"),
                SlotSpec("email"),
            ),
        ),
        IntentSpec(
            "create_deposant",
            entity="deposant",
            head="full_name",
            slots=(
                SlotSpec("first_name"),
                SlotSpec("last_name"),
                SlotSpec("phone"),
                SlotSpec("address"),
                SlotSpec("gender", required=False),
                SlotSpec("email", required=False),
                SlotSpec("rib", required=False),
            ),
        ),
        IntentSpec(
            "create_product",
            entity="product",
            head="name",
            slots=(
                SlotSpec("name"),
                SlotSpec("price"),
                SlotSpec("owner", resolve=True),
                SlotSpec("category", resolve=True),
                SlotSpec(
                    "commission",
                    required=False,
                    default=lambda s: 25 if _is_deposant_article(s) else None,
                ),
                SlotSpec("purchase_price", required=False),
            ),
        ),
        IntentSpec(
            "create_order",
            entity="order",
            head="client",
            slots=(
                SlotSpec("client", resolve=True),
                SlotSpec("products", resolve=True),
                SlotSpec("date", required=False),
            ),
        ),
        IntentSpec(
            "sell",
            entity="product",
            head="products",
            slots=(
                SlotSpec("products", resolve=True),
                SlotSpec("date", required=False),
            ),
        ),
        IntentSpec(
            "navigate",
            mutating=False,
            slots=(SlotSpec("page"), SlotSpec("query", required=False)),
        ),
    )
}

# Order in which a person's name parts are asked (the head "full_name" fills both).
NAME_FIELDS = ("first_name", "last_name")
