"""Optional fallback brain: a small local LLM behind an OpenAI-compatible endpoint (llama.cpp ``llama-server``,
vLLM, Ollama…). Off unless ``ASSISTANT_LLM_URL`` is set.

It is only asked when the rule parser understood nothing, and it is never trusted to act: it rewrites the
sentence into one canonical French command, which goes back through the same rule parser, slot validation
and confirmation step. A model that hallucinates can therefore at worst produce a wrong *draft* that the
admin sees and rejects; it cannot call the API, invent fields or leave the application's scope.
"""

from __future__ import annotations

import json
import logging
from datetime import date

import httpx

from ..config import Settings
from ..nlu.text import Lang
from .parser import Parsed, parse

log = logging.getLogger(__name__)

_SYSTEM = """Tu es le traducteur de commandes de repDepot, le back-office d'un dépôt-vente pour bébés en Tunisie.
L'utilisateur parle en derja tunisienne (arabe ou arabizi), en français ou en anglais, souvent mélangés.
Réécris sa phrase en UNE commande française simple, parmi exactement ces formes :
- "ajoute un client <prénom> <nom> téléphone <8 chiffres> adresse <adresse> email <email>"
- "ajoute un déposant <prénom> <nom> téléphone <8 chiffres> adresse <adresse>"
- "ajoute un produit <nom> prix <nombre> dinars catégorie <catégorie> déposant <nom ou 'boutique'> commission <nombre>%"
- "nouvelle commande client <nom> produits <références>"
- "vends <références>"
- "ouvre la page <clients|déposants|produits|commandes|catégories|tableau de bord>"
- "cherche <texte> dans <clients|déposants|produits|commandes>"
N'invente aucune valeur : omets ce qui n'a pas été dit. Les nombres en chiffres.
Si la demande ne concerne pas cette application, réponds exactement HORS_SUJET.
Réponds au format JSON {"command": "..."}."""

_SCHEMA = {
    "name": "command",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {"command": {"type": "string", "maxLength": 300}},
        "required": ["command"],
        "additionalProperties": False,
    },
}


class LlmFallback:
    def __init__(self, settings: Settings, transport: httpx.AsyncBaseTransport | None = None) -> None:
        headers = {"Authorization": f"Bearer {settings.llm_api_key}"} if settings.llm_api_key else {}
        self._http = httpx.AsyncClient(
            base_url=settings.llm_url.rstrip("/"),
            timeout=settings.llm_timeout_seconds,
            headers=headers,
            transport=transport,
        )
        self._model = settings.llm_model

    async def aclose(self) -> None:
        await self._http.aclose()

    async def rewrite(self, text: str) -> str | None:
        response = await self._http.post(
            "/v1/chat/completions",
            json={
                "model": self._model,
                "temperature": 0,
                "max_tokens": 120,
                "messages": [{"role": "system", "content": _SYSTEM}, {"role": "user", "content": text}],
                "response_format": {"type": "json_schema", "json_schema": _SCHEMA},
            },
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        command = str(json.loads(content).get("command", "")).strip()
        if not command or "HORS_SUJET" in command.upper():
            return None
        return command

    async def __call__(self, text: str, lang: Lang) -> Parsed | None:
        try:
            command = await self.rewrite(text)
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            log.warning("LLM fallback unavailable: %s", exc)
            return None
        if command is None:
            return None
        log.info("LLM rewrote %r → %r", text, command)
        parsed = parse(command, previous_lang="fr", today=date.today())
        return parsed if parsed.intent else None
