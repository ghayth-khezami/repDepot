-- ════════════════════════════════════════════════════════════════════════════
-- Import des contrats de dépôt papier (14 déposants, 1 contrat chacun).
--
-- Règles appliquées à la saisie :
--   · lignes surlignées en rouge / orange / rose  → non importées ;
--   · lignes surlignées en jaune                 → VENDU (vendu en boutique, à percevoir) ;
--   · lignes sans couleur                        → EN_VENTE ;
--   · commission boutique 25 % partout, la référence manuscrite devient la référence produit ;
--   · date de dépôt = date écrite sur le contrat (createdAt + signedAt), durée 3 ou 6 mois ;
--   · déposant sans adresse → « Manouba », positionné sur la boutique BebeDepot.
--
-- Idempotent : un déposant existant (même téléphone / email) est réutilisé, une référence
-- produit déjà présente est ignorée, et un contrat resté sans article est supprimé.
-- Aucun envoi de notification : les pushes du déposant ne partent que sur action dans l'app.
-- ════════════════════════════════════════════════════════════════════════════

-- Catégories principales (déjà créées par le seed en général).
INSERT INTO "categories" ("id", "categoryName", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, c, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
FROM unnest(ARRAY['Vêtements', 'Accessoires', 'Puériculture', 'Éveil et jeux', 'Chambre bébé', 'Maman']) AS c
ON CONFLICT ("categoryName") DO NOTHING;

CREATE TEMP TABLE "_imp_deposant" (
  k        TEXT PRIMARY KEY,
  prenom   TEXT NOT NULL,
  nom      TEXT NOT NULL,
  genre    TEXT NOT NULL,
  tel      TEXT NOT NULL,
  email    TEXT,
  adresse  TEXT,
  lat      DOUBLE PRECISION,
  lng      DOUBLE PRECISION,
  jour     DATE NOT NULL,
  mois     INT  NOT NULL,
  note     TEXT
);

INSERT INTO "_imp_deposant" VALUES
  ('faten',     'Faten',     'Ben Ali',    'F', '53749384', NULL,                           'Manouba',                    36.8130, 10.0660, '2026-07-16', 6, NULL),
  ('farah',     'Farah',     'Hamraoui',   'F', '20776121', 'fhamraoui124@gmail.com',       '7 Rue Asdrubal, Manouba',    36.8101, 10.0956, '2026-05-24', 6, NULL),
  ('azza',      'Azza',      'Ben Youssef','F', '29759016', NULL,                           'Ariana',                     36.8625, 10.1956, '2026-09-27', 6, 'WhatsApp : 21670969. Date absente du contrat papier : 27/09/2026 retenue d''après les références voisines.'),
  ('rihab',     'Rihab',     'Krimi',      'F', '28340666', NULL,                           'Manouba',                    36.8101, 10.0956, '2026-09-27', 6, NULL),
  ('asma',      'Asma',      'Kaabia',     'F', '53482326', NULL,                           'Manouba',                    36.8130, 10.0660, '2026-10-03', 6, NULL),
  ('ameni',     'Ameni',     '',           'F', '52211014', NULL,                           'Manouba',                    36.8101, 10.0956, '2026-10-09', 6, NULL),
  ('manel',     'Manel',     'Derouiche',  'F', '28522376', NULL,                           'Manouba',                    36.8101, 10.0956, '2026-10-19', 6, NULL),
  ('fatma',     'Fatma',     '',           'F', '28716893', NULL,                           'Hammamet',                   36.4000, 10.6167, '2026-10-21', 6, NULL),
  ('boutheina', 'Boutheina', 'Mahdaoui',   'F', '92228852', NULL,                           'Manouba',                    36.8130, 10.0660, '2026-11-10', 3, NULL),
  ('luisa',     'Luisa',     'Samihi',     'F', '33759228580', 'nascimentoluisa140@gmail.com', 'Den Den, Manouba',       36.8050, 10.1130, '2026-11-12', 3, 'Numéro français : +33 7 59 22 85 80.'),
  ('skander',   'Skander',   'Ben Harb',   'M', '98818124', NULL,                           'Manouba',                    36.8130, 10.0660, '2026-11-12', 3, NULL),
  ('khouloud',  'Khouloud',  'El Raï',     'F', '56829350', NULL,                           'El Agba, Tunis',             36.7930, 10.1180, '2026-11-17', 3, 'WhatsApp : 92320367.'),
  ('souha',     'Souha',     'Mosbahi',    'F', '23113887', NULL,                           'Monastir',                   35.7643, 10.8113, '2026-11-18', 3, NULL),
  ('safa',      'Safa',      'Sassi',      'F', '92981571', NULL,                           'El Omrane Supérieur, Tunis', 36.8275, 10.1550, '2026-11-23', 6, NULL);

-- cat : V = Vêtements, A = Accessoires, P = Puériculture, E = Éveil et jeux, C = Chambre bébé, M = Maman.
-- ref NULL → référence générée automatiquement (P-xxxxx).
CREATE TEMP TABLE "_imp_article" (
  k      TEXT NOT NULL,
  ref    TEXT,
  nom    TEXT NOT NULL,
  prix   NUMERIC(10,3) NOT NULL,
  cat    CHAR(1) NOT NULL,
  vendu  BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO "_imp_article" (k, ref, nom, prix, cat, vendu) VALUES
  -- Fatma — Hammamet (21/10/2026, 6 mois)
  ('fatma', '1875', 'Gilet', 15, 'V', FALSE),
  ('fatma', '1876', 'Salopette', 25, 'V', FALSE),
  ('fatma', '1877', 'Robe', 20, 'V', FALSE),
  ('fatma', '1878', 'Robe', 20, 'V', FALSE),
  ('fatma', '1879', 'Robe noire', 25, 'V', FALSE),
  ('fatma', '1880', 'Robe en jean', 25, 'V', FALSE),
  ('fatma', '1881', 'Gilet', 15, 'V', FALSE),
  ('fatma', '1882', 'Salopette', 25, 'V', FALSE),
  ('fatma', '1884', 'Porte-bébé rose', 20, 'P', FALSE),
  ('fatma', '1885', 'Veste en jean', 40, 'V', FALSE),
  ('fatma', '1886', 'Gilet', 15, 'V', FALSE),
  ('fatma', '1887', 'Pantalon', 15, 'V', FALSE),
  ('fatma', '1888', 'Pantalon', 15, 'V', FALSE),
  ('fatma', '1889', 'Pantalon', 15, 'V', FALSE),
  ('fatma', '1890', 'Pantalon', 15, 'V', FALSE),
  ('fatma', '1891', 'Pantalon', 15, 'V', FALSE),
  ('fatma', '1892', 'Pantalon', 15, 'V', FALSE),
  ('fatma', '1893', 'Pantalon de pyjama', 10, 'V', FALSE),
  ('fatma', '1894', 'Pantalon de pyjama', 10, 'V', FALSE),
  ('fatma', '1895', 'Pantalon de pyjama', 10, 'V', FALSE),
  ('fatma', '1896', 'Pantalon de pyjama', 10, 'V', FALSE),
  ('fatma', '1897', 'Pantalon de pyjama', 10, 'V', FALSE),
  ('fatma', '1898', 'Grenouillère en velours grise', 15, 'V', FALSE),
  ('fatma', '1899', 'Grenouillère sans manches en velours', 15, 'V', FALSE),
  ('fatma', '1900', 'Grenouillère en coton', 10, 'V', FALSE),
  ('fatma', '1901', 'Grenouillère en coton', 10, 'V', FALSE),
  ('fatma', '1902', 'Pull bleu', 10, 'V', FALSE),
  ('fatma', '1903', 'Pull', 15, 'V', FALSE),
  ('fatma', '1904', 'Pull', 15, 'V', FALSE),
  ('fatma', '1905', 'Pull', 15, 'V', FALSE),
  ('fatma', '1906', 'Pull', 15, 'V', FALSE),
  ('fatma', '1907', 'Jupe', 10, 'V', FALSE),
  ('fatma', '1950', 'Gilet Carina', 15, 'V', FALSE),
  ('fatma', '1951', 'Gilet noir', 15, 'V', FALSE),
  ('fatma', '1956', 'Gilet Carina', 15, 'V', FALSE),

  -- Faten Ben Ali (16/07/2026, 6 mois)
  ('faten', '1132', 'Sortie de clinique marron', 40, 'V', FALSE),
  ('faten', '1133', 'Tenue complète bleue', 50, 'V', FALSE),
  ('faten', '1304', 'Tenue Kiabi', 40, 'V', FALSE),
  ('faten', '1459', 'Chaussures Puma', 70, 'A', FALSE),
  ('faten', '1460', 'Chaussures nouveau-né', 15, 'A', FALSE),
  ('faten', '1672', 'Grenouillère bleue en velours', 35, 'V', FALSE),
  ('faten', '1673', 'Grenouillère Halloween', 25, 'V', FALSE),
  ('faten', '1674', 'Veste à capuche jaune', 25, 'V', FALSE),
  ('faten', '1675', 'Robe violette', 25, 'V', FALSE),
  ('faten', '1676', 'Robe rouge', 30, 'V', FALSE),
  ('faten', '2007', 'Manteau rouge', 80, 'V', FALSE),
  ('faten', '2008', 'Salopette', 30, 'V', FALSE),

  -- Farah Hamraoui — Manouba (24/05/2026, 6 mois)
  ('farah', 'P0115', 'Nid d''ange', 80, 'C', FALSE),

  -- Azza Ben Youssef — Ariana (6 mois)
  ('azza', '1488', 'Écharpe de portage', 35, 'P', FALSE),

  -- Rihab Krimi — Manouba (27/09/2026, 6 mois)
  ('rihab', '1478', 'Chemise Tommy Hilfiger', 30, 'V', FALSE),
  ('rihab', '1479', 'Doudoune Boss 1 an', 40, 'V', FALSE),
  ('rihab', '1480', 'Chemise H&M', 25, 'V', FALSE),
  ('rihab', '1481', 'Chaussures Nike', 35, 'A', FALSE),
  ('rihab', '1482', 'Chaussures Reebok', 30, 'A', FALSE),
  ('rihab', '1485', 'Chaussures Primigi', 25, 'A', FALSE),
  ('rihab', '1487', 'Chaussures La Fontaine, pointure 28', 30, 'A', FALSE),
  ('rihab', NULL,   'Peluche grise et couverture', 50, 'E', FALSE),

  -- Luisa Samihi — Den Den (12/11/2026, 3 mois)
  ('luisa', '2170', 'Combipilote polaire marron', 25, 'V', TRUE),
  ('luisa', '2171', 'Manteau rose', 25, 'V', FALSE),
  ('luisa', '2172', 'Veste en jean', 50, 'V', FALSE),
  ('luisa', '2173', 'Veste en cachemire Kiabi', 20, 'V', FALSE),
  ('luisa', '2174', 'Robe Zara', 15, 'V', FALSE),
  ('luisa', '2175', 'Manteau TAO', 20, 'V', FALSE),
  ('luisa', '2176', 'Chaussures Nike blanches', 40, 'A', FALSE),
  ('luisa', '2177', 'Boots noires', 10, 'A', FALSE),
  ('luisa', '2178', 'Chaussures nouveau-né', 10, 'A', TRUE),
  ('luisa', '2179', 'Chaussures nouveau-né roses', 15, 'A', FALSE),
  ('luisa', '2180', 'Pot pour enfant', 15, 'P', FALSE),
  ('luisa', '2181', 'Boots roses Safety Jogger', 15, 'A', FALSE),
  ('luisa', '2182', 'Chaussures, pointure 26', 25, 'A', FALSE),
  ('luisa', '2183', 'Peluche Stitch', 15, 'E', FALSE),

  -- Ameni — Manouba (09/10/2026, 6 mois)
  ('ameni', '1573', 'Boots Kiabi', 50, 'A', FALSE),
  ('ameni', '1574', 'Chaussures Zara', 30, 'A', FALSE),
  ('ameni', '1575', 'Chaussures Zara', 30, 'A', FALSE),
  ('ameni', '1576', 'Chaussures Geox', 20, 'A', FALSE),
  ('ameni', '1577', 'Ballerines H&M', 30, 'A', FALSE),
  ('ameni', '1578', 'Ballerines Zara', 25, 'A', FALSE),

  -- Souha Mosbahi — Monastir (18/11/2026, 3 mois)
  ('souha', '2247', 'Sucette Avent', 25, 'P', FALSE),
  ('souha', '2248', 'Sucette', 25, 'P', FALSE),
  ('souha', '2249', 'Sucette', 25, 'P', FALSE),
  ('souha', '2250', 'Livre en tissu', 35, 'E', FALSE),
  ('souha', '2251', 'Livre noir et blanc', 35, 'E', FALSE),
  ('souha', '2252', 'Grenouillère blanche Kiabi', 25, 'V', FALSE),
  ('souha', '2253', 'Pantalon Relaxed 2 ans', 20, 'V', FALSE),
  ('souha', '2254', 'Grenouillère corail en coton', 10, 'V', FALSE),
  ('souha', '2255', 'Grenouillère rose 0-3 mois', 10, 'V', FALSE),
  ('souha', '2256', 'Pantalon Zara', 20, 'V', FALSE),
  ('souha', '2257', 'Pantalon 2 ans', 20, 'V', FALSE),
  ('souha', '2258', 'Chaussons roses', 20, 'A', FALSE),
  ('souha', '2259', 'Lot de 3 paires de chaussettes', 30, 'A', FALSE),
  ('souha', '2260', 'Pantalon jaune Obaïbi', 20, 'V', FALSE),
  ('souha', '2261', 'Lot de 3 bodies H&M rose et beige', 25, 'V', FALSE),
  ('souha', '2262', 'Pantalon Zara bleu clair', 20, 'V', FALSE),
  ('souha', '2263', 'Grenouillère Vertbaudet', 30, 'V', FALSE),
  ('souha', '2264', 'Grenouillère 1 mois', 10, 'V', TRUE),

  -- Manel Derouiche — Manouba (19/10/2026, 6 mois)
  ('manel', '1757', 'Sac à langer', 60, 'M', FALSE),
  ('manel', '1758', 'Boots', 60, 'A', FALSE),
  ('manel', '1760', 'Converse', 15, 'A', FALSE),

  -- Asma Kaabia (03/10/2026, 6 mois)
  ('asma', '1515', 'Lot de tee-shirts manches courtes 6 mois', 30, 'V', FALSE),
  ('asma', '1528', 'Lot de 2 bodies naissance', 15, 'V', FALSE),
  ('asma', '1529', 'Body 6 mois', 10, 'V', FALSE),
  ('asma', '1530', 'Lot de 3 bodies manches longues 1 mois', 40, 'V', FALSE),
  ('asma', '1533', 'Tenue 3 pièces', 25, 'V', FALSE),
  ('asma', '1534', 'Lot de 3 grenouillères Shein', 35, 'V', FALSE),
  ('asma', '1535', 'Tenue 0-3 mois', 25, 'V', FALSE),
  ('asma', '1536', 'Landau', 60, 'C', FALSE),

  -- Skander Ben Harb (12/11/2026, 3 mois)
  ('skander', NULL, 'Poussette', 650, 'P', FALSE),

  -- Safa Sassi — El Omrane Supérieur (23/11/2026, 6 mois)
  ('safa', '2442', 'Manteau Kiabi', 35, 'V', FALSE),
  ('safa', '2443', 'Manteau Kiabi', 35, 'V', FALSE),
  ('safa', '2444', 'Tenue OshKosh', 60, 'V', FALSE),
  ('safa', '2445', 'Grenouillère', 35, 'V', FALSE),
  ('safa', '2445B', 'Tenue OshKosh', 60, 'V', FALSE),
  ('safa', '2446', 'Tire-lait', 90, 'P', FALSE),
  ('safa', '2446B', 'Grenouillère', 35, 'V', FALSE),
  ('safa', '2447', 'Chaussures', 25, 'A', FALSE),
  ('safa', '2447B', 'Grenouillère en coton', 25, 'V', FALSE),
  ('safa', '2448', 'Chaussures', 25, 'A', FALSE),
  ('safa', '2448B', 'Grenouillère en coton', 25, 'V', FALSE),
  ('safa', '2449', 'Robe en fourrure rose', 80, 'V', FALSE),
  ('safa', '2450', 'Robe en fourrure rose', 80, 'V', FALSE),
  ('safa', '2451', 'Konfita', 15, 'A', FALSE),
  ('safa', '2452', 'Konfita', 15, 'A', FALSE),
  ('safa', '2453', 'Chaussures', 50, 'A', FALSE),
  ('safa', '2454', 'Chaussures', 50, 'A', FALSE),

  -- Boutheina Mahdaoui (10/11/2026, 3 mois)
  ('boutheina', '2116', 'Boots Pom d''Api marron, pointure 26', 60, 'A', FALSE),
  ('boutheina', '2117', 'Boots fourrées, pointure 24', 60, 'A', FALSE),
  ('boutheina', '2118', 'Boots fourrées, pointure 27', 60, 'A', FALSE),

  -- Khouloud El Raï — El Agba (17/11/2026, 3 mois)
  ('khouloud', '2223', 'Combipilote polaire rose', 40, 'V', FALSE),
  ('khouloud', '2224', 'Grenouillère beige', 35, 'V', FALSE),
  ('khouloud', '2225', 'Grenouillère La Mère et l''Enfant', 35, 'V', FALSE),
  ('khouloud', '2226', 'Tenue Shein noir et blanc', 35, 'V', TRUE),
  ('khouloud', '2227', 'Manteau Primark bleu', 35, 'V', TRUE),
  ('khouloud', '2228', 'Tenue pull et pantalon', 30, 'V', TRUE),
  ('khouloud', '2229', 'Écharpe et turban (shooting photo)', 25, 'A', FALSE),
  ('khouloud', '2230', 'Robe, chaussures et collant', 40, 'V', TRUE),
  ('khouloud', '2232', 'Manteau blanc et noir', 35, 'V', FALSE),
  ('khouloud', '2233', 'Robe beige 6-9 mois', 50, 'V', FALSE),
  ('khouloud', '2234', 'Tenue beige Primark', 20, 'V', FALSE),
  ('khouloud', '2235', 'Boots', 10, 'A', TRUE),
  ('khouloud', '2236', 'Chaussures jaunes, pointure 18', 20, 'A', FALSE),
  ('khouloud', '2237', 'Pull Obaïbi', 15, 'V', FALSE),
  ('khouloud', '2238', 'Pantalon Kiabi', 15, 'V', FALSE),
  ('khouloud', '2239', 'Pantalon 3 mois', 10, 'V', FALSE),
  ('khouloud', '2240', 'Lot de 2 bodies', 15, 'V', TRUE),
  ('khouloud', '2246', 'Manteau Shein', 30, 'V', TRUE);

DO $$
DECLARE
  d            RECORD;
  a            RECORD;
  v_client     TEXT;
  v_contract   TEXT;
  v_product    TEXT;
  v_category   TEXT;
  v_at         TIMESTAMP(3);
  v_price_m    INT;
  v_shop_m     INT;
  v_inserted   INT;
BEGIN
  FOR d IN SELECT * FROM "_imp_deposant" ORDER BY jour, k LOOP
    -- Date de dépôt à midi, heure de Tunis (comme depositDateAt côté API), stockée en UTC.
    v_at := ((d.jour::text || ' 12:00:00+01')::timestamptz AT TIME ZONE 'UTC');

    -- Déposant : réutilisé s'il existe déjà (même téléphone ou même email).
    v_client := NULL;
    INSERT INTO "co_clients" ("id", "firstName", "lastName", "address", "lat", "lng", "email", "phoneNumber", "gender", "createdAt", "updatedAt")
    VALUES (gen_random_uuid()::text, d.prenom, d.nom, d.adresse, d.lat, d.lng, d.email, d.tel, d.genre, v_at, (now() AT TIME ZONE 'UTC'))
    ON CONFLICT DO NOTHING
    RETURNING "id" INTO v_client;
    IF v_client IS NULL THEN
      SELECT "id" INTO v_client FROM "co_clients"
      WHERE "phoneNumber" = d.tel OR (d.email IS NOT NULL AND lower("email") = lower(d.email))
      ORDER BY ("phoneNumber" = d.tel) DESC
      LIMIT 1;
    END IF;
    IF v_client IS NULL THEN
      RAISE NOTICE 'Déposant % ignoré : impossible de le créer ou de le retrouver.', d.k;
      CONTINUE;
    END IF;

    IF EXISTS (SELECT 1 FROM "deposit_requests" WHERE "coClientId" = v_client AND "internalNote" LIKE 'Contrat papier importé%') THEN
      RAISE NOTICE 'Contrat de % déjà importé.', d.k;
      CONTINUE;
    END IF;

    -- Contrat : numéro DV-AAAA-NNNN de la séquence, lien de suivi aléatoire (24 caractères base64url).
    v_contract := gen_random_uuid()::text;
    INSERT INTO "deposit_requests" (
      "id", "fullName", "phoneNumber", "proposedPrice", "photos", "status", "createdAt", "updatedAt",
      "coClientId", "contractNumber", "trackingToken", "durationMonths", "internalNote", "signedAt"
    ) VALUES (
      v_contract,
      trim(d.prenom || ' ' || d.nom),
      d.tel,
      0,
      ARRAY[]::text[],
      'CONFIRMED',
      v_at,
      (now() AT TIME ZONE 'UTC'),
      v_client,
      'DV-' || extract(year FROM d.jour)::int || '-' || lpad(nextval('contract_number_seq')::text, 4, '0'),
      -- 18 octets aléatoires (2 UUID v4, sans extension pgcrypto) → 24 caractères base64url.
      translate(encode(
        decode(replace(gen_random_uuid()::text, '-', ''), 'hex')
        || substring(decode(replace(gen_random_uuid()::text, '-', ''), 'hex') FROM 1 FOR 2),
        'base64'), '+/', '-_'),
      d.mois,
      'Contrat papier importé.' || COALESCE(' ' || d.note, ''),
      v_at
    );

    v_inserted := 0;
    FOR a IN SELECT * FROM "_imp_article" WHERE k = d.k ORDER BY ref NULLS LAST LOOP
      SELECT "id" INTO v_category FROM "categories" WHERE "categoryName" = CASE a.cat
        WHEN 'V' THEN 'Vêtements'
        WHEN 'A' THEN 'Accessoires'
        WHEN 'P' THEN 'Puériculture'
        WHEN 'E' THEN 'Éveil et jeux'
        WHEN 'C' THEN 'Chambre bébé'
        ELSE 'Maman'
      END;

      -- Même calcul que splitCommission : part boutique = 25 % arrondi au millime.
      v_price_m := round(a.prix * 1000)::int;
      v_shop_m  := floor((v_price_m::bigint * 2500 + 5000) / 10000)::int;

      v_product := NULL;
      INSERT INTO "products" (
        "id", "productName", "PrixVente", "isDepot", "depotPercentage", "surcharge", "gain", "isDispo",
        "coclientId", "categoryId", "createdAt", "updatedAt", "ref", "status", "soldAt", "payoutStatus",
        "shopAmountMillimes", "depositorAmountMillimes", "depositRequestId"
      ) VALUES (
        gen_random_uuid()::text,
        a.nom,
        v_price_m / 1000.0,
        TRUE,
        25,
        0,
        v_shop_m / 1000.0,
        NOT a.vendu,
        v_client,
        v_category,
        v_at,
        (now() AT TIME ZONE 'UTC'),
        COALESCE(a.ref, 'P-' || lpad(nextval('product_ref_seq')::text, 5, '0')),
        CASE WHEN a.vendu THEN 'VENDU' ELSE 'EN_VENTE' END::"ProductStatus",
        CASE WHEN a.vendu THEN (now() AT TIME ZONE 'UTC') END,
        CASE WHEN a.vendu THEN 'A_PERCEVOIR'::"PayoutStatus" END,
        v_shop_m,
        v_price_m - v_shop_m,
        v_contract
      )
      ON CONFLICT ("ref") DO NOTHING
      RETURNING "id" INTO v_product;

      IF v_product IS NULL THEN
        RAISE NOTICE 'Article % (%) ignoré : référence déjà utilisée.', a.ref, d.k;
        CONTINUE;
      END IF;

      INSERT INTO "product_categories" ("productId", "categoryId") VALUES (v_product, v_category)
      ON CONFLICT DO NOTHING;
      v_inserted := v_inserted + 1;
    END LOOP;

    IF v_inserted = 0 THEN
      -- Tout existait déjà (import rejoué ou saisi à la main) : pas de contrat vide.
      DELETE FROM "deposit_requests" WHERE "id" = v_contract;
      RAISE NOTICE 'Contrat de % non créé : aucun nouvel article.', d.k;
      CONTINUE;
    END IF;

    -- Total du contrat = somme des prix de vente (comme refreshContractTotals).
    UPDATE "deposit_requests"
    SET "proposedPrice" = (SELECT COALESCE(sum("PrixVente"), 0) FROM "products" WHERE "depositRequestId" = v_contract)
    WHERE "id" = v_contract;
  END LOOP;
END $$;

DROP TABLE "_imp_article";
DROP TABLE "_imp_deposant";
