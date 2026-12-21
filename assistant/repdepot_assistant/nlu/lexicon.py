"""Vocabulary of the back office in derja (Arabic script + Arabizi), French and English.

Entries are written *folded* (see ``text.fold``): lower case, no accents, ة→ه, أ/إ/آ→ا, ى→ي, ڨ→ق.
Arabic clitics (و / ال / ب / ل…) are stripped automatically by the matcher, so "والعنوان" matches "عنوان".
To teach the assistant a new word, add it here; nothing else changes.
"""

from __future__ import annotations


def words(text: str) -> tuple[str, ...]:
    """Phrases separated by "|" (a phrase may have several words)."""
    return tuple(p.strip() for p in text.split("|") if p.strip())


# ─────────────────────────────── Actions ───────────────────────────────
ACTIONS: dict[str, tuple[str, ...]] = {
    "create": words(
        "zid|zidli|zidlna|nzid|zeyed|ajoute|ajouter|ajoutez|ajout|rajoute|rajouter|add|create|creer|cree|creez|"
        "nouveau|nouvelle|new|a3mel|a3mli|a3melli|a3mlli|sajel|sajjel|sajelli|sajjelli|7ot|7otli|enregistre|"
        "enregistrer|inscris|inscrire|register|زيد|زيدلي|زيدلنا|نزيد|اعمل|اعملي|اعمللي|سجل|سجلي|سجللي|حط|حطلي|"
        "جديد|جديده|ضيف|ضيفلي|zayed|dhif|dhifli|jdid|jdida|jdide|jdod|نحب نزيد|n7eb nzid|nheb nzid|"
        "ajouti|ajoutili|ajoutli|ajoutilna|ajouteli|اجوتي|اجوتيلي|اجوتلي|اجوتيلنا|اجتالي|اجوتالي|اجو تالي|اجوت|"
        "اجوتي لي|اجوتو|اجوتيو|ازوتي|اجوتيه|اجوط|اجوطي|اجوطيلي|اكريي|crée|creeli"
    ),
    "navigate": words(
        "ouvre|ouvrir|ouvrez|ouvres|va|vas|aller|allez|emmene|affiche|afficher|montre|montrer|open|go|show|take me|"
        "navigate|7el|7ell|7elli|hel|hell|helli|a7el|ahel|warini|wareni|warrini|dkhol|odkhol|emchi|rou7|"
        "حل|حللي|افتح|افتحلي|هزني|وديني|وريني|ادخل|امشي|روح|اعطيني|خرجلي|طلعلي|page"
    ),
    "search": words(
        "cherche|chercher|recherche|rechercher|trouve|trouver|find|search|look for|lawej|lawwej|lawejli|fatech|"
        "fattech|9alleb|lawajli|لوج|لوجلي|لوجل|فتش|فتشلي|قلب|قلبلي|ابحث|ابحثلي|دور|دورلي"
    ),
    "sell": words(
        "vendu|vendue|vends|vendre|vente|sold|sell|bi3t|bi3na|bi3tha|bi3tou|ba3t|بعت|بعنا|بعتها|بعتو|بيع|تباع|تباعت"
    ),
    "help": words(
        "aide|aidez|help|que peux tu faire|qu est ce que tu sais faire|what can you do|chnowa tnajem|chnoua tnajem|"
        "chnowa ta3mel|شنوه تنجم|شنو تنجم|شنوه تعمل|كيفاش نخدم|comment ca marche|how does it work"
    ),
}

# ─────────────────────────────── Entities ───────────────────────────────
ENTITIES: dict[str, tuple[str, ...]] = {
    "client": words(
        "client|clients|cliente|clientes|customer|customers|klient|kliyan|cleon|kliyon|كليان|كلينت|كليون|زبون|zboun|"
        "zbouna|عميل|كليونت|كليانه|كلينه|كلاينت|كليانت|klian|clien|klien"
    ),
    "deposant": words(
        "deposant|deposante|deposants|deposantes|depositor|consignor|depozon|depozan|depozant|ديبوزون|ديبوزان|"
        "ديبوزونت|مودع|co client|coclient|deposance|deposanse|deposan|depozan|ديبوزانت|دبوزون|دبوزان|ديبوزنت|"
        "ديبوزو|دي بوزون|ديبوزانس|ديبوسون|ديبوزن"
    ),
    "product": words(
        "produit|produits|article|articles|item|items|product|products|produi|prodwi|برودوي|برودويه|سلعه|sel3a|"
        "7aja|حاجه|ارتيكل|artikl"
    ),
    "order": words("commande|commandes|order|orders|komand|kommand|komonda|كوموند|كمند|كوماند|طلبيه|talabiya"),
    "category": words("categorie|categories|category|rayon|rayons|كاتيقوري|كاتيقوريه|صنف|sanf"),
}

# ─────────────────────────────── Pages (navigation) ───────────────────────────────
PAGES: dict[str, tuple[str, ...]] = {
    "/": words(
        "tableau de bord|dashboard|accueil|home|statistiques|stats|داشبورد|الرئيسيه|الاحصائيات|lpage principale|"
        "page principale"
    ),
    "/depots/nouveau": words(
        "deposants|deposant|nouveau depot|depot|depots|depositors|ديبوزون|ديبوزونات|مودعين|depozon|contrat|contrats"
    ),
    "/products": words(
        "produits|produit|articles|article|products|product|برودوي|برودويات|السلعه|sel3a|stock|prodwi|prodwiyet|produiet"
    ),
    "/clients": words("clients|client|customers|كليان|الكليان|زبائن|zbeyen|kliyan|klien|kliyen"),
    "/commands": words(
        "commandes|commande|orders|order|كوموند|كوموندات|الكوموندات|طلبيات|livraisons|komand|komandet|komandat"
    ),
    "/categories": words("categories|categorie|category|rayons|كاتيقوري|الاصناف|sous categories"),
    "/scan": words("scan|scanner|scanne|qr|code barre|code qr|douchette|سكانير|سكان"),
    "/horaires": words("horaires|horaire|heures d ouverture|opening hours|schedule|المواعيد|الوقت|اوقات العمل"),
    "/avis-clients": words("avis|avis clients|reviews|feedback|feedbacks|الاراء|الارا|تعليقات"),
    "/newsletter": words("newsletter|newsletters|نيوزلاتر|abonnes"),
    "/users": words("utilisateurs|users|admins|comptes|المستخدمين|الحسابات"),
    "/youtube": words("youtube|boutique|site|reglages|parametres|settings|يوتيوب|الاعدادات"),
    "/coups-de-coeur": words("coups de coeur|coup de coeur|favoris|favorites|j aime"),
}
PAGE_LABELS: dict[str, dict[str, str]] = {
    "/": {"ar": "لوحة القيادة", "fr": "le tableau de bord", "en": "the dashboard"},
    "/depots/nouveau": {"ar": "الديبوزونات", "fr": "les déposants", "en": "the depositors"},
    "/products": {"ar": "البرودويات", "fr": "les produits", "en": "the products"},
    "/clients": {"ar": "الكليان", "fr": "les clients", "en": "the customers"},
    "/commands": {"ar": "الكوموندات", "fr": "les commandes", "en": "the orders"},
    "/categories": {"ar": "الكاتيقوريات", "fr": "les catégories", "en": "the categories"},
    "/scan": {"ar": "السكانير", "fr": "le scanner", "en": "the scanner"},
    "/horaires": {"ar": "المواعيد", "fr": "les horaires", "en": "the opening hours"},
    "/avis-clients": {"ar": "آراء الكليان", "fr": "les avis clients", "en": "the customer reviews"},
    "/newsletter": {"ar": "النيوزلاتر", "fr": "la newsletter", "en": "the newsletter"},
    "/users": {"ar": "المستخدمين", "fr": "les utilisateurs", "en": "the users"},
    "/youtube": {"ar": "إعدادات البوتيك", "fr": "les réglages boutique", "en": "the shop settings"},
    "/coups-de-coeur": {"ar": "الكو دو كور", "fr": "les coups de cœur", "en": "the favourites"},
}

# ─────────────────────────────── Answers ───────────────────────────────
YES = words(
    "oui|ouais|yes|yeah|yep|ok|okay|okey|d accord|daccord|valide|valider|validez|confirme|confirmer|confirm|vas y|"
    "go|ey|eyh|eyeh|ay|iyeh|iyyeh|ايه|اي|ايوه|نعم|naam|behi|بهي|mriguel|مريقل|sahit|صحيت|akid|اكيد|تمام|tamam|"
    "c est bon|c bon|parfait|exact|correct|yalla|يلا|sure|of course|بالطبيعه|ey behi|ايه بهي"
)
NO = words("non|no|nope|la|لا|lé|lee|pas ca|mouch hakka|موش هكا|غالط|ghalet|faux|wrong")
CANCEL = words(
    "annule|annuler|annulez|cancel|stop|arrete|arreter|laisse tomber|oublie|forget it|never mind|barra|batel|"
    "battel|بطل|khalli|khali|خلي|sayeb|سيب|ma3adch|معادش|ما عادش|نسا|انسى|ensa"
)
GREETINGS = words(
    "salut|bonjour|bonsoir|hello|hi|hey|aslema|asslema|salam|اسلامه|عسلامه|سلام|السلام عليكم|marhba|مرحبا"
)
THANKS = words("merci|thanks|thank you|yaatik saha|ya3tik sa77a|يعطيك الصحه|عيشك|ychich|3aychek|barcha merci")

# ─────────────────────────────── Field cues ───────────────────────────────
FIELD_CUES: dict[str, tuple[str, ...]] = {
    "first_name": words(
        "prenom|first name|firstname|esmou|esmo|ismou|ismo|esmha|ismha|esm|ism|اسمو|اسمه|اسمها|اسم|سميتو|سميتها|"
        "il s appelle|elle s appelle|s appelle|appelle|called|named|smitou"
    ),
    "last_name": words(
        "nom de famille|nom|last name|lastname|surname|family name|la9bou|l9abou|la9bha|la9eb|لقبو|لقبه|لقبها|لقب"
    ),
    "phone": words(
        "telephone|tel|phone|portable|mobile|numero de telephone|numero|num|number|noumrou|nomrou|nemrou|numrou|"
        "noumrou telefoun|نومرو|نمرو|رقم|رقمو|رقمها|تليفون|تلفون|بورتابل|تيليفون|تاليفون|تاليفونا|تلفونو|تليفونو|"
        "تلفونها|نمرة|نومرة|نيمرو|نومرو تاليفون|نمرو تاليفونا|نمرو تلفون|نمرو تليفون|telifoun|tilifoun|tel num"
    ),
    "address": words(
        "adresse|address|addresse|3onwen|onwen|عنوان|عنوانو|عنوانها|sakna|saken|ساكن|ساكنه|يسكن|تسكن|habite|"
        "يسكن في|ساكن في|ساكنه في|تسكن في|يسكن ف|yeskon|yoskon|teskon|saken fi|sakna fi|داره في|darou fi|"
        "ادريس|ادراس|ادرس|adresstou|عنوانو هو|"
        "domicile|lives in|lives at|domicilie"
    ),
    "email": words("email|e mail|mail|courriel|adresse mail|adresse email|ايمايل|ايميل|الايميل|ميل|imail"),
    "price": words(
        "prix|pris|price|soum|سوم|سومو|سومها|سعر|coute|cost|costs|yeswa|يسوى|bsoum|prix de vente|selling price"
    ),
    "purchase_price": words(
        "prix d achat|prix achat|achat|purchase price|cost price|bought for|chrineh|chritou|chritha|شريناه|شريتو|شريتها"
    ),
    "category": words("categorie|category|rayon|sanf|صنف|كاتيقوري|كاتيقوريه|fil categorie|dans la categorie"),
    "commission": words(
        "commission|pourcentage|pourcent|percent|percentage|nesba|نسبه|كوميسيون|komision|bel mia|بالميه|fil mia|"
        "في الميه"
    ),
    "gender": words("sexe|genre|gender|جنس"),
    "rib": words("rib|r i b|compte bancaire|bank account|رقم الحساب|حساب بنكي|ريب"),
    "owner": words(
        "deposant|deposante|depositor|mta3|mte3|متاع|متع|de la part de|appartient a|belongs to|من عند|men 3and|"
        "deposance|ديبوزانت|دبوزون|"
        "ديبوزون|consigne par"
    ),
    "client": words("client|cliente|customer|pour|for|lel|للكليان|للزبون|لكليان"),
    "products": words("produits|produit|articles|article|items|item|products|product|برودوي|ref|reference|refs"),
    "date": words("date|nhar|نهار|du jour|le jour|dated"),
    "name": words("nom du produit|nom de l article|product name|esmou|esm|اسمو|اسم|called|appele|appelee|nommé|nomme"),
}

# Owner = the shop itself (not a déposant's article).
SHOP_OWNER = words(
    "boutique|magasin|shop|store|notre|nous|a nous|mta3na|mte3na|متاعنا|7anout|الحانوت|حانوت|البوتيك|بوتيك|"
    "la boutique|le magasin"
)
GENDER_F = words("femme|madame|mme|dame|woman|female|lady|mra|مرا|مراه|امراه|بنت|bent|fille|sayda|سيده|f")
GENDER_M = words("homme|monsieur|mr|man|male|rajel|راجل|رجل|sidi|سيدي|ولد|wled|garcon|m")

# Words that carry no value between a cue and its value ("son nom c'est …", "esmou howa …").
FILLERS = frozenset(
    words(
        "c|est|c est|ce|son|sa|ses|le|la|les|l|du|de|des|un|une|its|it|is|the|a|his|her|their|howa|hiya|houwa|هو|"
        "هي|متاعو|متاعها|mte3ou|mta3ou|mte3ha|mta3ha|egal|est de|a|fi|في|b|ب|en|in|at|vers|qui|que|"
        "w|و|et|and|bel|bil|bi|avec|with|بال|men|من"
    )
)
TRAILING_CONNECTORS = frozenset(words("w|و|et|and|wa|we|bel|bil|avec|with|بال|,|;"))
