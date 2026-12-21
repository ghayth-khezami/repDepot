"""Thin async client of the NestJS API.

The assistant never touches the database: every read and write goes through the same API as the back
office, with the signed-in admin's own JWT, so validation, permissions, refs, commissions and audit stay
in one place. One pooled ``httpx.AsyncClient`` is shared by all sessions.
"""

from __future__ import annotations

import logging
from typing import Any

import httpx

log = logging.getLogger(__name__)


class BackofficeError(Exception):
    """The API refused the request (validation, conflict…): ``message`` is readable by the admin."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


class SessionExpired(BackofficeError):
    pass


class Unreachable(Exception):
    pass


def _message(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return response.text[:200] or response.reason_phrase
    msg = body.get("message") if isinstance(body, dict) else None
    if isinstance(msg, list):
        return " · ".join(str(m) for m in msg)
    if isinstance(msg, dict) and isinstance(msg.get("message"), str):
        return str(msg["message"])
    return str(msg or response.reason_phrase)


class Backoffice:
    def __init__(self, base_url: str, timeout: float = 10.0, transport: httpx.AsyncBaseTransport | None = None) -> None:
        self._http = httpx.AsyncClient(
            base_url=base_url,
            timeout=httpx.Timeout(timeout, connect=5.0),
            limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
            headers={"User-Agent": "repDepot-assistant/0.1"},
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _request(self, method: str, url: str, token: str, **kwargs: Any) -> Any:
        try:
            response = await self._http.request(method, url, headers={"Authorization": f"Bearer {token}"}, **kwargs)
        except httpx.HTTPError as exc:
            log.warning("API %s %s unreachable: %s", method, url, exc)
            raise Unreachable(str(exc)) from exc
        if response.status_code == 401:
            raise SessionExpired(401, _message(response))
        if response.status_code >= 400:
            raise BackofficeError(response.status_code, _message(response))
        return response.json() if response.content else None

    # ── identity ──
    async def me(self, token: str) -> dict[str, Any]:
        data = await self._request("GET", "/auth/me", token)
        return dict(data.get("user") or {})

    # ── lookups ──
    async def categories(self, token: str) -> list[dict[str, Any]]:
        data = await self._request("GET", "/categories", token, params={"page": 1, "limit": 100})
        return list(data.get("data", []))

    async def list_page(self, token: str, url: str, page: int, limit: int = 100) -> dict[str, Any]:
        return dict(await self._request("GET", url, token, params={"page": page, "limit": limit}))

    async def search_deposants(self, token: str, q: str) -> list[dict[str, Any]]:
        return list(await self._request("GET", "/deposants/search", token, params={"q": q}))

    async def deposant_overview(self, token: str, deposant_id: str) -> dict[str, Any]:
        return dict(await self._request("GET", f"/deposants/{deposant_id}/overview", token))

    async def search_clients(self, token: str, q: str) -> list[dict[str, Any]]:
        data = await self._request("GET", "/clients", token, params={"search": q, "page": 1, "limit": 10})
        return list(data.get("data", []))

    async def search_products(self, token: str, q: str, limit: int = 10) -> list[dict[str, Any]]:
        data = await self._request(
            "GET", "/products/admin/list", token, params={"search": q, "page": 1, "limit": limit}
        )
        return list(data.get("data", []))

    # ── writes ──
    async def create_client(self, token: str, body: dict[str, Any]) -> dict[str, Any]:
        return dict(await self._request("POST", "/clients", token, json=body))

    async def create_deposant(self, token: str, body: dict[str, Any]) -> dict[str, Any]:
        return dict(await self._request("POST", "/co-clients", token, json=body))

    async def create_product(self, token: str, body: dict[str, Any]) -> dict[str, Any]:
        return dict(await self._request("POST", "/products", token, json=body))

    async def create_contract(self, token: str, body: dict[str, Any]) -> dict[str, Any]:
        return dict(await self._request("POST", "/depots", token, json=body))

    async def add_contract_items(self, token: str, contract_id: str, items: list[dict[str, Any]]) -> dict[str, Any]:
        return dict(await self._request("POST", f"/depots/{contract_id}/items", token, json={"items": items}))

    async def create_order(self, token: str, body: dict[str, Any]) -> dict[str, Any]:
        return dict(await self._request("POST", "/commands", token, json=body))

    async def sell_in_shop(self, token: str, product_ids: list[str], day: str | None) -> dict[str, Any]:
        body: dict[str, Any] = {"productIds": product_ids}
        if day:
            body["date"] = day
        return dict(await self._request("POST", "/commands/sur-place", token, json=body))
