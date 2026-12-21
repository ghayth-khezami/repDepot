# repDepot — assistant vocal du back-office

L'admin parle en **derja tunisienne** (arabe ou arabizi), en **français** ou en **anglais**, mélangés ou non.
repDepot comprend, demande ce qui manque, montre un récapitulatif et n'écrit **qu'après confirmation**.
Tout tourne sur le serveur : aucune API externe, aucun service de reconnaissance du navigateur.

```
Navigateur (back-office React)                      Serveur
┌───────────────────────────────┐   WebSocket   ┌─────────────────────────────────────────────┐
│ AudioWorklet 16 kHz PCM16     │ ────────────▶ │ FastAPI /ws (1 session = 1 admin)           │
│ détection de parole (VAD)     │  binaire +    │  ├ Whisper-small derja (faster-whisper int8)│
│ orbe animée + panneau         │  JSON         │  ├ mot d'activation « repDepot »             │
│ navigation + rafraîchissement │ ◀──────────── │  ├ NLU à règles (derja/fr/en) + dialogue    │
│ réponses vocales (TTS)        │   réponses    │  └ actions ──HTTP──▶ API NestJS (JWT admin) │
└───────────────────────────────┘               └─────────────────────────────────────────────┘
```

## Ce qu'il sait faire

| Demande (exemples) | Action |
|---|---|
| « زيد كليان جديد أحمد بن علي » · « ajoute un client… » | crée un client (prénom, nom, téléphone, adresse, email) |
| « zid déposant Fatma Trabelsi 98 818 124 Sousse » | crée un déposant |
| « Ajoute un produit poussette 45 dinars pour Sarra, puériculture » | ajoute l'article au contrat du jour du déposant (ou en crée un), ou un article boutique |
| « commande pour Ahmed : D-5-19 et D-5-20 » | crée une commande (articles en vente uniquement) |
| « bi3t D-5-19 embare7 » | vente sur place, à la date dite |
| « warini el komand » · « cherche Sarra dans les déposants » | ouvre la page, avec la recherche remplie |
| « annule » · « بطّل » · « non, le prix c'est 40 » | annule, ou corrige un champ |

Hors application (cuisine, météo…) : il refuse poliment. Il répond dans la langue de l'admin.

## Fonctionnement

* **Mot d'activation** : avec l'oreille activée dans le panneau, dire « repDepot » ouvre l'assistant
  (animation + son). Sinon : clic sur l'orbe ou **Ctrl+Espace**. Une commande peut suivre dans la même
  phrase : « repDepot, zid client ».
* **Champs obligatoires** : ceux de l'API. S'il en manque, il les demande un par un (3 essais max par
  champ). Chaque champ est aussi modifiable au clavier sur la fiche.
* **Confirmation** : rien n'est écrit sans « oui » / « ey » / bouton Confirmer. Si l'API refuse
  (ex. email déjà utilisé), le brouillon est gardé pour corriger.
* **Sécurité** : seuls les ADMIN entrent (JWT vérifié par `GET /auth/me`, premier message, 5 s max).
  Origine du navigateur vérifiée. Toutes les écritures passent par l'API NestJS avec le jeton de l'admin
  (validation, refs, commissions, audit : rien n'est contourné).
* **Robustesse** : file de travail bornée, un seul décodage à la fois, extraits du mot d'activation
  périmés ignorés, limite de 30 requêtes/min, ping toutes les 25 s, reconnexion avec backoff.

## Modèle et données

* Reconnaissance vocale : [`TheBiggyBang/whisper-small-tunisian-derja-ct2`](https://huggingface.co/TheBiggyBang/whisper-small-tunisian-derja-ct2)
  (Apache-2.0), Whisper-small affiné sur la derja et l'alternance arabe/français (jeux LinTO / TunSwitch,
  CC-BY-4.0). Environ 245 Mo en int8, CPU uniquement.
* Compréhension : analyseur à règles (`nlu/`) : lexique derja (arabe + arabizi), français et anglais,
  nombres parlés (« خمسة و عشرين », « 25 alf », « quatre-vingt-dix-huit »), téléphones, emails dictés,
  références D-x-y, dates relatives (« lyoum », « embare7 »), correspondance floue des noms
  (translittération arabe→latin).
* Repli optionnel : petit LLM local compatible OpenAI (`ASSISTANT_LLM_URL`, ex. `llama-server`). Il ne
  fait que reformuler une phrase non comprise ; le résultat repasse par l'analyseur et la confirmation.
  Désactivé par défaut (VPS ≤ 4 Go).

## Installation locale

```bash
cd assistant
python -m venv .venv && .venv/Scripts/pip install -e ".[dev]"   # Linux : .venv/bin/pip
.venv/Scripts/python scripts/download_model.py
cp .env.example .env            # ajuster ASSISTANT_API_BASE_URL
.venv/Scripts/python -m repdepot_assistant
```

Le back-office se connecte à `ws://localhost:8765/ws` en dev (`VITE_ASSISTANT_WS_URL` pour changer).

Tests et qualité : `pytest` (62 tests : NLU, dialogue, WebSocket de bout en bout), `ruff check .`,
`mypy repdepot_assistant`.

## Déploiement (VPS)

```bash
sudo apt install -y python3-venv
cd ~/repDepot/assistant
python3 -m venv .venv && .venv/bin/pip install -e .
.venv/bin/python scripts/download_model.py
cp .env.example .env
#   ASSISTANT_API_BASE_URL=http://127.0.0.1:<port de bebedepot-api>
#   ASSISTANT_ALLOWED_ORIGINS=https://<domaine du back-office>
#   ASSISTANT_STT_THREADS=<nombre de vCPU>
pm2 start deploy/ecosystem.config.cjs && pm2 save
```

Puis ajouter `deploy/nginx-assistant.conf` dans le bloc `server` du back-office, et reconstruire le
back-office (il se connecte alors à `wss://<domaine>/assistant/ws`).

## Performances et limites

* Un décodage Whisper-small sur CPU prend quelques secondes (l'encodeur traite une fenêtre fixe de
  30 s). Mesuré : ~6–7 s sur un i5 portable sur batterie, ~12–15 s quand le même PC fait aussi tourner
  l'API, Vite et Chrome. Sur le VPS, compter environ 3 à 8 s selon les vCPU libres. La fiche et la saisie
  au clavier restent instantanées.
* Le mot d'activation passe par le même modèle : seuls les extraits courts (0,35–4 s) sont envoyés, un
  seul à la fois, et ignorés si une commande est en cours. Pour une écoute permanente moins coûteuse :
  entraîner un modèle openWakeWord « repDepot » (ONNX, quelques Mo) et le brancher dans `audio/wake.py`.
* Réponses vocales : voix du navigateur. Une voix arabe doit être installée sur le poste pour entendre
  les réponses en derja ; sinon elles s'affichent seulement.
