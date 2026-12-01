-- ТЗ №1, миграция 7: клиенты, контакты, сделки и версии КП (PR-3).
-- До запуска, §8.2: таблицы небольшие; непустые contacts и длинный текст проверены до DDL.
-- SERIAL и CHAR(3) соответствуют модели Prisma и принятому формату валют (§5.1).
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, changing-column-type, ban-drop-column, renaming-column, prefer-identity, ban-char-field

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- До запуска, §8.2: contacts не переносится. При данных останавливаемся без потерь.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM clients WHERE contacts IS NOT NULL) THEN
    RAISE EXCEPTION 'clients.contacts is not empty, see TZ01 plan section 8.2';
  END IF;
  IF EXISTS (SELECT 1 FROM clients WHERE char_length(name) > 200
      OR char_length(legal_name) > 300 OR char_length(inn) > 12 OR char_length(notes) > 2000) THEN
    RAISE EXCEPTION 'clients text exceeds the new limits, review before migrating';
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "ClientType" AS ENUM ('LEGAL_ENTITY', 'SOLE_PROPRIETOR', 'INDIVIDUAL');

-- CreateEnum
CREATE TYPE "ClientConsentBasis" AS ENUM ('CONTRACT', 'WRITTEN', 'OTHER');

-- CreateEnum
CREATE TYPE "DealStage" AS ENUM ('NEW_LEAD', 'QUALIFICATION', 'FIRST_CALL', 'PROJECT_CALCULATION', 'INDIVIDUAL_PROPOSAL', 'SECOND_CALL', 'FINAL_PROPOSAL', 'CONTRACT_APPROVAL', 'CONTRACT_SIGNED');

-- CreateEnum
CREATE TYPE "DealStatus" AS ENUM ('OPEN', 'WON', 'LOST');

-- CreateEnum
CREATE TYPE "ProposalKind" AS ENUM ('CALCULATION', 'INDIVIDUAL', 'FINAL');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('DRAFT', 'SENT', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ProposalItemSource" AS ENUM ('SERVICE', 'PACKAGE', 'MANUAL');

-- squawk-ignore renaming-column
-- До запуска, §8.2: API был заглушкой, сохраняем значение прежней колонки.
ALTER TABLE "clients" RENAME COLUMN "inn" TO "bin_iin";
ALTER TABLE "clients" ALTER COLUMN "bin_iin" TYPE VARCHAR(12);

-- AlterTable
ALTER TABLE "clients" DROP COLUMN "contacts",
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "requisites" JSONB,
ADD COLUMN     "type" "ClientType" NOT NULL DEFAULT 'LEGAL_ENTITY',
ADD COLUMN     "updated_by_id" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "name" SET DATA TYPE VARCHAR(200),
ALTER COLUMN "legal_name" SET DATA TYPE VARCHAR(300),
ALTER COLUMN "notes" SET DATA TYPE VARCHAR(2000);

-- CreateTable
CREATE TABLE "client_contacts" (
    "id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "full_name" VARCHAR(200) NOT NULL,
    "position" VARCHAR(100),
    "phone" VARCHAR(50),
    "email" VARCHAR(254),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "consent_given_on" DATE,
    "consent_basis" "ClientConsentBasis",
    "consent_document_ref" VARCHAR(300),
    "anonymized_at" TIMESTAMPTZ(3),
    "anonymized_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "client_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deals" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "client_id" UUID NOT NULL,
    "contact_id" UUID,
    "responsible_user_id" UUID NOT NULL,
    "direction_id" UUID,
    "stage" "DealStage" NOT NULL DEFAULT 'NEW_LEAD',
    "status" "DealStatus" NOT NULL DEFAULT 'OPEN',
    "amount" DECIMAL(14,2),
    "expected_close_on" DATE,
    "lost_reason_id" UUID,
    "lost_comment" VARCHAR(2000),
    "lost_at" TIMESTAMPTZ(3),
    "won_at" TIMESTAMPTZ(3),
    "approved_proposal_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deal_stage_history" (
    "id" BIGSERIAL NOT NULL,
    "deal_id" UUID NOT NULL,
    "from_stage" "DealStage",
    "to_stage" "DealStage" NOT NULL,
    "from_status" "DealStatus",
    "to_status" "DealStatus" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    "comment" VARCHAR(2000),

    CONSTRAINT "deal_stage_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposals" (
    "id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "kind" "ProposalKind" NOT NULL,
    "status" "ProposalStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" CHAR(3) NOT NULL DEFAULT 'KZT',
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "valid_until" DATE,
    "locked_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "approved_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "proposals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proposal_items" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "source" "ProposalItemSource" NOT NULL,
    "service_id" UUID,
    "package_id" UUID,
    "parent_item_id" UUID,
    "name" VARCHAR(200) NOT NULL,
    "billing_type" "ServiceType" NOT NULL,
    "work_unit_id" UUID,
    "volume" DECIMAL(12,3),
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_price" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "proposal_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_client_contacts_client_id" ON "client_contacts"("client_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_anonymized_by_id" ON "client_contacts"("anonymized_by_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_created_by_id" ON "client_contacts"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_client_contacts_updated_by_id" ON "client_contacts"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_client_contacts_id_client_id" ON "client_contacts"("id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_number" ON "deals"("number");

-- CreateIndex
CREATE INDEX "ix_deals_client_id" ON "deals"("client_id");

-- CreateIndex
CREATE INDEX "ix_deals_contact_client" ON "deals"("contact_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_deals_responsible_status" ON "deals"("responsible_user_id", "status");

-- CreateIndex
CREATE INDEX "ix_deals_direction_status" ON "deals"("direction_id", "status");

-- CreateIndex
CREATE INDEX "ix_deals_lost_reason_id" ON "deals"("lost_reason_id");

-- CreateIndex
CREATE INDEX "ix_deals_approved_proposal" ON "deals"("approved_proposal_id", "id");

-- CreateIndex
CREATE INDEX "ix_deals_created_by_id" ON "deals"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_deals_updated_by_id" ON "deals"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_id_direction_id" ON "deals"("id", "direction_id");

-- CreateIndex
CREATE INDEX "ix_deal_stage_history_deal_id" ON "deal_stage_history"("deal_id", "id");

-- CreateIndex
CREATE INDEX "ix_deal_stage_history_changed_by_id" ON "deal_stage_history"("changed_by_id");

-- CreateIndex
CREATE INDEX "ix_proposals_approved_by_id" ON "proposals"("approved_by_id");

-- CreateIndex
CREATE INDEX "ix_proposals_created_by_id" ON "proposals"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_proposals_updated_by_id" ON "proposals"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposals_version" ON "proposals"("deal_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposals_id_deal_id" ON "proposals"("id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_service_id" ON "proposal_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_package_id" ON "proposal_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_work_unit_id" ON "proposal_items"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_proposal_items_parent" ON "proposal_items"("parent_item_id", "proposal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposal_items_line_no" ON "proposal_items"("proposal_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_proposal_items_id_proposal_id" ON "proposal_items"("id", "proposal_id");

-- CreateIndex
CREATE INDEX "ix_clients_created_by_id" ON "clients"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_clients_updated_by_id" ON "clients"("updated_by_id");

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "fk_clients_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_client_id" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_anonymized_by_id" FOREIGN KEY ("anonymized_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_contacts" ADD CONSTRAINT "fk_client_contacts_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_client_id" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_contact_client" FOREIGN KEY ("contact_id", "client_id") REFERENCES "client_contacts"("id", "client_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_responsible_user_id" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_lost_reason_id" FOREIGN KEY ("lost_reason_id") REFERENCES "deal_loss_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_approved_proposal" FOREIGN KEY ("approved_proposal_id", "id") REFERENCES "proposals"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deals" ADD CONSTRAINT "fk_deals_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "fk_deal_stage_history_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deal_stage_history" ADD CONSTRAINT "fk_deal_stage_history_changed_by_id" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_approved_by_id" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposals" ADD CONSTRAINT "fk_proposals_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_proposal_id" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_package_id" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "proposal_items" ADD CONSTRAINT "fk_proposal_items_parent" FOREIGN KEY ("parent_item_id", "proposal_id") REFERENCES "proposal_items"("id", "proposal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- Уникален БИН юридического лица; ИИН может встречаться у физлица и его ИП.
CREATE UNIQUE INDEX "uq_clients_legal_bin_iin" ON "clients" ("bin_iin")
  WHERE "type" = 'LEGAL_ENTITY' AND "bin_iin" IS NOT NULL;
CREATE UNIQUE INDEX "uq_client_contacts_primary" ON "client_contacts" ("client_id")
  WHERE "is_primary" AND "is_active";

ALTER TABLE "clients" ADD CONSTRAINT "ck_clients_bin_iin"
  CHECK (bin_iin IS NULL OR bin_iin ~ '^[0-9]{12}$');
ALTER TABLE "client_contacts"
  ADD CONSTRAINT "ck_client_contacts_consent" CHECK (
    (consent_given_on IS NULL) = (consent_basis IS NULL)
    AND (consent_document_ref IS NULL OR consent_given_on IS NOT NULL)),
  ADD CONSTRAINT "ck_client_contacts_anonymized" CHECK (anonymized_at IS NULL OR (
    NOT is_active AND NOT is_primary AND phone IS NULL AND email IS NULL
    AND position IS NULL AND consent_document_ref IS NULL
    AND full_name = 'Обезличенный контакт ' || left(id::text, 8)));
ALTER TABLE "deals"
  ADD CONSTRAINT "ck_deals_direction_from_calculation" CHECK (
    stage IN ('NEW_LEAD','QUALIFICATION','FIRST_CALL') OR direction_id IS NOT NULL),
  ADD CONSTRAINT "ck_deals_loss_rules" CHECK (
    (status = 'LOST' AND stage NOT IN ('CONTRACT_APPROVAL','CONTRACT_SIGNED')
      AND lost_reason_id IS NOT NULL AND lost_comment IS NOT NULL
      AND btrim(lost_comment) <> '' AND lost_at IS NOT NULL)
    OR (status <> 'LOST' AND lost_reason_id IS NULL AND lost_comment IS NULL AND lost_at IS NULL)),
  ADD CONSTRAINT "ck_deals_won_stage" CHECK ((status = 'WON') = (stage = 'CONTRACT_SIGNED')),
  ADD CONSTRAINT "ck_deals_amount_non_negative" CHECK (amount >= 0);
ALTER TABLE "proposals"
  ADD CONSTRAINT "ck_proposals_currency" CHECK (currency ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "ck_proposals_fx_rate" CHECK (
    (currency = 'KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL)
    OR (currency <> 'KZT' AND fx_rate IS NOT NULL AND fx_rate > 0 AND fx_rate_date IS NOT NULL)),
  ADD CONSTRAINT "ck_proposals_amounts_non_negative" CHECK (total_amount >= 0 AND discount_amount >= 0),
  ADD CONSTRAINT "ck_proposals_version_no" CHECK (version_no > 0),
  ADD CONSTRAINT "ck_proposals_lock_state" CHECK (
    (status = 'DRAFT') = (locked_at IS NULL)
    AND ((status IN ('APPROVED','SUPERSEDED')) = (approved_at IS NOT NULL AND approved_by_id IS NOT NULL)));
ALTER TABLE "proposal_items"
  ADD CONSTRAINT "ck_proposal_items_source" CHECK (
    (source = 'SERVICE' AND service_id IS NOT NULL AND package_id IS NULL)
    OR (source = 'PACKAGE' AND package_id IS NOT NULL AND service_id IS NULL)
    OR (source = 'MANUAL' AND service_id IS NULL AND package_id IS NULL)),
  ADD CONSTRAINT "ck_proposal_items_volume" CHECK (volume IS NULL OR (work_unit_id IS NOT NULL AND volume > 0)),
  ADD CONSTRAINT "ck_proposal_items_amounts" CHECK (line_no > 0 AND quantity > 0 AND unit_price >= 0 AND total_price >= 0),
  ADD CONSTRAINT "ck_proposal_items_parent" CHECK (parent_item_id IS NULL OR parent_item_id <> id);

-- Снимок неизменяем. Менять можно только служебные поля разрешённого перехода статуса.
CREATE FUNCTION forbid_locked_proposal_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Locked proposal' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposals_locked', HINT = 'trg_proposals_locked';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','updated_at','updated_by_id','approved_at','approved_by_id'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','version','updated_at','updated_by_id','approved_at','approved_by_id'])
       OR NOT (NEW.status = OLD.status
          OR (OLD.status = 'SENT' AND NEW.status IN ('APPROVED','REJECTED'))
          OR (OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED'))
       OR (NOT (OLD.status = 'SENT' AND NEW.status = 'APPROVED') AND
          (NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.approved_by_id IS DISTINCT FROM OLD.approved_by_id))
    THEN
      RAISE EXCEPTION 'Locked proposal' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposals_locked', HINT = 'trg_proposals_locked';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "trg_proposals_locked" BEFORE UPDATE OR DELETE ON "proposals"
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_change();

-- Блокировка родителя сериализует правку позиций и фиксацию КП, в том числе raw SQL.
CREATE FUNCTION forbid_locked_proposal_item_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE locked timestamptz;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT locked_at INTO locked FROM proposals WHERE id = OLD.proposal_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked proposal item' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposal_items_locked', HINT = 'trg_proposal_items_locked';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT locked_at INTO locked FROM proposals WHERE id = NEW.proposal_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked proposal item' USING ERRCODE = '23514', CONSTRAINT = 'trg_proposal_items_locked', HINT = 'trg_proposal_items_locked';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER "trg_proposal_items_locked" BEFORE INSERT OR UPDATE OR DELETE ON "proposal_items"
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change();
