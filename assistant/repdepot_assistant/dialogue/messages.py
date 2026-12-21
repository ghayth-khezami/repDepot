"""Everything the assistant says, in derja (Arabic script, read well by Arabic voices), French and English.

The reply language follows the admin's last sentence (``text.detect_lang``).
"""

from __future__ import annotations

from typing import Any

from ..nlu.text import Lang

_T: dict[str, dict[str, str]] = {
    # ── conversation ──
    "wake": {"ar": "نعم؟ شنوة نعملك؟", "fr": "Oui ? Je t'écoute.", "en": "Yes? I'm listening."},
    "greeting": {
        "ar": "عسلامة! أنا repDepot. قلّي شنوة نعملك في التطبيقة.",
        "fr": "Bonjour ! Je suis repDepot. Dis-moi ce que je fais pour toi dans l'application.",
        "en": "Hi! I'm repDepot. Tell me what to do in the app.",
    },
    "thanks": {"ar": "بالسلامة، ديما في الخدمة!", "fr": "Avec plaisir !", "en": "You're welcome!"},
    "help": {
        "ar": "نجم نزيدلك كليان، ديبوزون، برودوي ولا كوموند، نسجّل بيعة في البوتيك، نلوّج على حاجة، "
        "ولا نحلّلك أي صفحة. مثلا: «زيد كليان اسمو أحمد بن صالح نومرو 55 863 578».",
        "fr": "Je peux ajouter un client, un déposant, un produit ou une commande, enregistrer une vente en "
        "boutique, chercher, ou ouvrir une page. Par exemple : « ajoute un client Ahmed Ben Salah, "
        "téléphone 55 863 578 ».",
        "en": "I can add a customer, a depositor, a product or an order, record an in-shop sale, search, or "
        'open a page. For example: "add a customer Ahmed Ben Salah, phone 55 863 578".',
    },
    "out_of_scope": {
        "ar": "سامحني، أنا كان نعاونك في التطبيقة متاع Bébé Dépôt (كليان، ديبوزون، برودوي، كوموند، صفحات).",
        "fr": "Désolé, je ne m'occupe que de l'application Bébé Dépôt (clients, déposants, produits, "
        "commandes, pages).",
        "en": "Sorry, I only help with the Bébé Dépôt app (customers, depositors, products, orders, pages).",
    },
    "not_understood": {
        "ar": "ما فهمتكش مليح، عاود قولها بطريقة أخرى.",
        "fr": "Je n'ai pas bien compris, peux-tu reformuler ?",
        "en": "I didn't quite get that, could you rephrase?",
    },
    "no_speech": {"ar": "ما سمعت شي.", "fr": "Je n'ai rien entendu.", "en": "I didn't hear anything."},
    "cancelled": {"ar": "باهي، بطّلت.", "fr": "D'accord, j'annule.", "en": "OK, cancelled."},
    "nothing_to_cancel": {"ar": "ما فمّا شي نبطّلو.", "fr": "Il n'y a rien à annuler.", "en": "Nothing to cancel."},
    "switched": {
        "ar": "خلّيت {previous} وبديت حاجة جديدة.",
        "fr": "J'abandonne {previous} et je passe à la nouvelle demande.",
        "en": "I dropped {previous} and moved on to the new request.",
    },
    "navigate": {"ar": "هاني نحلّلك {page}.", "fr": "J'ouvre {page}.", "en": "Opening {page}."},
    "navigate_search": {
        "ar": "هاني نلوّج على «{query}» في {page}.",
        "fr": "Je cherche « {query} » dans {page}.",
        "en": 'Searching "{query}" in {page}.',
    },
    "unsupported_create_category": {
        "ar": "الكاتيقوريات تتزاد من الصفحة متاعها، هاني نحلّهالك.",
        "fr": "Les catégories s'ajoutent depuis leur page, je te l'ouvre.",
        "en": "Categories are added from their page, opening it.",
    },
    # ── confirmation ──
    "confirm": {
        "ar": "{summary}. نأكّد؟",
        "fr": "{summary}. Je confirme ?",
        "en": "{summary}. Shall I confirm?",
    },
    "confirm_again": {
        "ar": "قلّي «إيه» باش نسجّل، ولا «لا» باش نبطّل، ولا بدّل حاجة.",
        "fr": "Dis « oui » pour enregistrer, « non » pour annuler, ou corrige un champ.",
        "en": 'Say "yes" to save, "no" to cancel, or correct a field.',
    },
    "what_to_change": {
        "ar": "باهي، شنوة نبدّل؟",
        "fr": "D'accord, qu'est-ce que je change ?",
        "en": "OK, what should I change?",
    },
    "saving": {"ar": "هاني نسجّل…", "fr": "J'enregistre…", "en": "Saving…"},
    "api_error": {
        "ar": "ما نجمتش نسجّل: {message}",
        "fr": "Impossible d'enregistrer : {message}",
        "en": "Couldn't save: {message}",
    },
    "api_unreachable": {
        "ar": "السيرفر ما يجاوبش توا، عاود بعد شوية.",
        "fr": "Le serveur ne répond pas, réessaie dans un instant.",
        "en": "The server isn't responding, try again shortly.",
    },
    "session_expired": {
        "ar": "الجلسة وفات، اعمل connexion من جديد.",
        "fr": "Ta session a expiré, reconnecte-toi.",
        "en": "Your session expired, please sign in again.",
    },
    # ── done ──
    "done_create_client": {
        "ar": "تزاد الكليان {name}.",
        "fr": "Client {name} ajouté.",
        "en": "Customer {name} added.",
    },
    "done_create_deposant": {
        "ar": "تزاد الديبوزون {name} (رقم {number}).",
        "fr": "Déposant {name} ajouté (n° {number}).",
        "en": "Depositor {name} added (no. {number}).",
    },
    "done_create_product": {
        "ar": "تزاد البرودوي «{name}» ({ref}). تنجم تزيد التصاور من الفيش متاعو.",
        "fr": "Produit « {name} » ajouté ({ref}). Tu peux ajouter ses photos depuis sa fiche.",
        "en": 'Product "{name}" added ({ref}). You can add its photos from its page.',
    },
    "done_create_order": {
        "ar": "تعملت الكوموند متاع {client} ({count} برودوي).",
        "fr": "Commande de {client} créée ({count} article(s)).",
        "en": "Order for {client} created ({count} item(s)).",
    },
    "done_sell": {
        "ar": "تسجّلت البيعة في البوتيك ({count} برودوي).",
        "fr": "Vente en boutique enregistrée ({count} article(s)).",
        "en": "In-shop sale recorded ({count} item(s)).",
    },
    # ── questions (one per field) ──
    "ask_first_name": {"ar": "شنوة اسمو؟", "fr": "Quel est son prénom ?", "en": "What's the first name?"},
    "ask_last_name": {"ar": "و شنوة لقبو؟", "fr": "Et son nom de famille ?", "en": "And the last name?"},
    "ask_phone": {
        "ar": "شنوة نومرو التليفون؟ (8 أرقام)",
        "fr": "Quel est son numéro de téléphone ? (8 chiffres)",
        "en": "What's the phone number? (8 digits)",
    },
    "ask_address": {"ar": "وين ساكن؟ (العنوان)", "fr": "Quelle est son adresse ?", "en": "What's the address?"},
    "ask_email": {
        "ar": "شنوة الإيميل متاعو؟ قولو حرف بحرف، مثلا « sarra arobase gmail point com ».",
        "fr": "Quel est son email ? (ex. : sarra point ben arobase gmail point com)",
        "en": "What's the email? (e.g. sarra dot ben at gmail dot com)",
    },
    "ask_name": {"ar": "شنوة اسم البرودوي؟", "fr": "Quel est le nom du produit ?", "en": "What's the product name?"},
    "ask_price": {"ar": "قدّاش سومو؟", "fr": "Quel est son prix ?", "en": "What's the price?"},
    "ask_owner": {
        "ar": "البرودوي متاع شكون؟ قول اسم الديبوزون، ولا «البوتيك».",
        "fr": "À qui est l'article ? Dis le nom du déposant, ou « boutique ».",
        "en": 'Whose item is it? Say the depositor\'s name, or "shop".',
    },
    "ask_category": {"ar": "في أنا كاتيقوري؟", "fr": "Dans quelle catégorie ?", "en": "Which category?"},
    "ask_client": {
        "ar": "الكوموند لشكون؟ (اسم ولا نومرو الكليان)",
        "fr": "Pour quel client ? (nom ou téléphone)",
        "en": "For which customer? (name or phone)",
    },
    "ask_products": {
        "ar": "شنوّة البرودويات؟ قول الريفيرونس (مثلا D-5-19) ولا الاسم.",
        "fr": "Quels articles ? Dis la référence (ex. D-5-19) ou le nom.",
        "en": "Which items? Say the reference (e.g. D-5-19) or the name.",
    },
    "ask_page": {"ar": "أنا صفحة نحلّلك؟", "fr": "Quelle page j'ouvre ?", "en": "Which page should I open?"},
    # ── field errors ──
    "error_phone_digits": {
        "ar": "النومرو لازمو 8 أرقام. عاود قولو.",
        "fr": "Le téléphone doit avoir 8 chiffres. Redis-le.",
        "en": "The phone number needs 8 digits. Say it again.",
    },
    "error_email_invalid": {
        "ar": "الإيميل موش واضح. قولو حرف بحرف بـ «point» و «arobase».",
        "fr": "Je n'ai pas compris l'email. Dis-le avec « point » et « arobase ».",
        "en": 'I didn\'t get the email. Say it with "dot" and "at".',
    },
    "error_commission_values": {
        "ar": "الكوميسيون لازمها من 5 لـ 50 بالمية (5، 10، 15…).",
        "fr": "La commission doit être entre 5 et 50 % par pas de 5.",
        "en": "Commission must be 5 to 50% in steps of 5.",
    },
    "error_amount_invalid": {
        "ar": "السوم موش صحيح.",
        "fr": "Le prix n'est pas valide.",
        "en": "The price isn't valid.",
    },
    "error_rib_digits": {
        "ar": "الريب لازمو 20 رقم.",
        "fr": "Le RIB doit avoir 20 chiffres.",
        "en": "The RIB needs 20 digits.",
    },
    "give_up_field": {
        "ar": "ما نجمتش نفهم {field}. نجم تكمّل من الفورمولار، ولا قول «بطّل».",
        "fr": "Je n'arrive pas à comprendre {field}. Tu peux compléter dans le formulaire, ou dire « annule ».",
        "en": 'I can\'t get {field}. You can fill it in the form, or say "cancel".',
    },
    # ── lookups ──
    "not_found_category": {
        "ar": "ما لقيتش كاتيقوري «{query}». الموجودين: {options}.",
        "fr": "Je ne trouve pas la catégorie « {query} ». Il y a : {options}.",
        "en": 'No category "{query}". Available: {options}.',
    },
    "not_found_owner": {
        "ar": "ما لقيتش ديبوزون «{query}». قول اسمو ولا نومروه، ولا «البوتيك».",
        "fr": "Je ne trouve pas de déposant « {query} ». Dis son nom ou son téléphone, ou « boutique ».",
        "en": 'No depositor "{query}". Say their name or phone, or "shop".',
    },
    "not_found_client": {
        "ar": "ما لقيتش كليان «{query}». قول اسمو ولا نومروه.",
        "fr": "Je ne trouve pas de client « {query} ». Dis son nom ou son téléphone.",
        "en": 'No customer "{query}". Say their name or phone.',
    },
    "not_found_products": {
        "ar": "ما لقيتش: {query}. عاود قول الريفيرونس.",
        "fr": "Introuvable : {query}. Redis la référence.",
        "en": "Not found: {query}. Say the reference again.",
    },
    "not_for_sale": {
        "ar": "{ref} موش في البيع توا ({status}).",
        "fr": "{ref} n'est pas en vente ({status}).",
        "en": "{ref} isn't on sale ({status}).",
    },
    "choose": {
        "ar": "لقيت برشا: {options}. شكون فيهم؟",
        "fr": "J'en trouve plusieurs : {options}. Lequel ?",
        "en": "I found several: {options}. Which one?",
    },
}

# Field names on the confirmation card and in messages.
_FIELDS: dict[str, dict[str, str]] = {
    "first_name": {"ar": "الاسم", "fr": "Prénom", "en": "First name"},
    "last_name": {"ar": "اللقب", "fr": "Nom", "en": "Last name"},
    "phone": {"ar": "التليفون", "fr": "Téléphone", "en": "Phone"},
    "address": {"ar": "العنوان", "fr": "Adresse", "en": "Address"},
    "email": {"ar": "الإيميل", "fr": "Email", "en": "Email"},
    "gender": {"ar": "الجنس", "fr": "Genre", "en": "Gender"},
    "rib": {"ar": "الريب", "fr": "RIB", "en": "RIB"},
    "name": {"ar": "اسم البرودوي", "fr": "Produit", "en": "Product"},
    "price": {"ar": "السوم", "fr": "Prix", "en": "Price"},
    "purchase_price": {"ar": "سوم الشراء", "fr": "Prix d'achat", "en": "Purchase price"},
    "owner": {"ar": "متاع", "fr": "Appartient à", "en": "Belongs to"},
    "category": {"ar": "الكاتيقوري", "fr": "Catégorie", "en": "Category"},
    "commission": {"ar": "الكوميسيون", "fr": "Commission", "en": "Commission"},
    "client": {"ar": "الكليان", "fr": "Client", "en": "Customer"},
    "products": {"ar": "البرودويات", "fr": "Articles", "en": "Items"},
    "date": {"ar": "التاريخ", "fr": "Date", "en": "Date"},
    "contract": {"ar": "الكونترا", "fr": "Contrat", "en": "Contract"},
    "page": {"ar": "الصفحة", "fr": "Page", "en": "Page"},
}

_INTENT_TITLES: dict[str, dict[str, str]] = {
    "create_client": {"ar": "كليان جديد", "fr": "Nouveau client", "en": "New customer"},
    "create_deposant": {"ar": "ديبوزون جديد", "fr": "Nouveau déposant", "en": "New depositor"},
    "create_product": {"ar": "برودوي جديد", "fr": "Nouveau produit", "en": "New product"},
    "create_order": {"ar": "كوموند جديدة", "fr": "Nouvelle commande", "en": "New order"},
    "sell": {"ar": "بيعة في البوتيك", "fr": "Vente en boutique", "en": "In-shop sale"},
    "navigate": {"ar": "صفحة", "fr": "Page", "en": "Page"},
}


def say(key: str, lang: Lang, **values: Any) -> str:
    template = _T[key].get(lang) or _T[key]["fr"]
    return template.format(**values) if values else template


def field_label(name: str, lang: Lang) -> str:
    return _FIELDS.get(name, {}).get(lang, name)


def intent_title(name: str, lang: Lang) -> str:
    return _INTENT_TITLES.get(name, {}).get(lang, name)


def gender_label(value: str, lang: Lang) -> str:
    return {"F": {"ar": "مرا", "fr": "Femme", "en": "Woman"}, "M": {"ar": "راجل", "fr": "Homme", "en": "Man"}}[value][
        lang
    ]


def money(value: float) -> str:
    """30 → "30 DT", 12.5 → "12,500 DT" (Tunisian notation)."""
    if value == int(value):
        return f"{int(value)} DT"
    return f"{value:.3f}".replace(".", ",") + " DT"
