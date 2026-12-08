-- ════════════════════════════════════════════════════════════════════════════
-- Contrats papier importés : les articles surlignés en jaune ont été vendus en boutique
-- et payés. On les enregistre comme le fait l'app pour un « Achat sur place » :
--   · une commande par contrat, client « Client sur place », livrée, adresse de la boutique ;
--   · les articles passent à « Payé » (déposant réglé, paidAt renseigné).
-- Idempotent : un article déjà présent dans une commande n'est pas repris.
-- Toutes les dates en UTC (le fuseau du serveur Postgres n'a pas d'effet).
-- ════════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
  v_now      TIMESTAMP(3) := (now() AT TIME ZONE 'UTC');
  v_address  TEXT;
  v_client   TEXT;
  c          RECORD;
  v_command  TEXT;
  v_when     TIMESTAMP(3);
BEGIN
  SELECT COALESCE(NULLIF(trim("shopAddress"), ''), 'Route Campus universitaire, Manouba')
  INTO v_address FROM "site_settings" LIMIT 1;
  v_address := COALESCE(v_address, 'Route Campus universitaire, Manouba');

  -- Client partagé des ventes en boutique (même email que WALK_IN_EMAIL côté API).
  INSERT INTO "clients" ("id", "firstName", "lastName", "address", "email", "phoneNumber", "createdAt", "updatedAt")
  VALUES (gen_random_uuid()::text, 'Client', 'sur place', v_address, 'sur-place@bebedepot.local', '00000000', v_now, v_now)
  ON CONFLICT ("email") DO NOTHING;
  SELECT "id" INTO v_client FROM "clients" WHERE "email" = 'sur-place@bebedepot.local';

  FOR c IN
    SELECT p."depositRequestId" AS contract_id,
           array_agg(p."id" ORDER BY p."ref") AS product_ids,
           count(*)::int AS n,
           sum(p."PrixVente") AS total,
           LEAST(min(p."soldAt"), v_now) AS sold_at
    FROM "products" p
    JOIN "deposit_requests" d ON d."id" = p."depositRequestId"
    WHERE d."internalNote" LIKE 'Contrat papier importé%'
      AND p."status" = 'VENDU'
      AND NOT EXISTS (SELECT 1 FROM "command_details" cd WHERE cd."productId" = p."id")
    GROUP BY p."depositRequestId"
  LOOP
    v_command := gen_random_uuid()::text;
    v_when := COALESCE(c.sold_at, v_now);

    INSERT INTO "commands" (
      "id", "productsNumber", "PrixVente", "PrixAchat", "status", "dateLivraison",
      "acceptedAt", "deliveredAt", "adresseLivraison", "createdAt", "updatedAt"
    ) VALUES (
      v_command, c.n, c.total, 0, 'DELIVERED', v_when,
      v_when, v_when, 'Achat sur place — ' || v_address, v_when, v_now
    );

    INSERT INTO "command_details" ("id", "commandId", "productId", "clientId", "coClientId", "createdAt", "updatedAt")
    SELECT gen_random_uuid()::text, v_command, pid, v_client, NULL, v_when, v_now
    FROM unnest(c.product_ids) AS pid;

    UPDATE "products"
    SET "isDispo" = FALSE,
        "soldAt" = v_when,
        "payoutStatus" = 'PAYE',
        "paidAt" = v_when,
        "updatedAt" = v_now
    WHERE "id" = ANY (c.product_ids);
  END LOOP;
END $$;
