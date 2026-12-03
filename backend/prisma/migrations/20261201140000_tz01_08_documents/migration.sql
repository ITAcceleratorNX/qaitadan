-- ТЗ №1, миграция 8: договоры, версии, приложения и типизированные связи файлов.
-- До запуска, §8.2: удаляемое не переносится; непустые таблицы останавливают миграцию до DDL.
-- До запуска заменяем enum и поля пустых таблиц; обычные индексы соответствуют Prisma.
-- SMALLINT хранит только год 1900–9999; блокировки ограничены по времени.
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, changing-column-type, ban-drop-column, ban-drop-constraint, ban-drop-type, ban-drop-index, ban-drop-default, renaming-object, require-concurrent-index-deletion, adding-required-field, prefer-bigint-over-smallint, prefer-identity, ban-char-field
SET lock_timeout = '5s';
SET statement_timeout = '60s';
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM contracts) THEN
    RAISE EXCEPTION 'contracts is not empty, see TZ01 plan section 8.2';
  END IF;
  IF EXISTS (SELECT 1 FROM documents) THEN
    RAISE EXCEPTION 'documents is not empty, see TZ01 plan section 8.2';
  END IF;
END $$;

-- CreateEnum
CREATE TYPE "ContractKind" AS ENUM ('CONTRACT', 'APPENDIX');

-- CreateEnum
CREATE TYPE "ContractVersionStatus" AS ENUM ('DRAFT', 'ON_APPROVAL', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ContractItemSource" AS ENUM ('SERVICE', 'PACKAGE', 'MANUAL');

-- CreateEnum
CREATE TYPE "ContractApprovalDecision" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PeriodUnit" AS ENUM ('MONTH', 'DAY');

-- CreateEnum
CREATE TYPE "DocumentCounterKind" AS ENUM ('CONTRACT');

-- AlterEnum
BEGIN;
CREATE TYPE "ContractStatus_new" AS ENUM ('DRAFT', 'ON_APPROVAL', 'SIGNED', 'COMPLETED', 'TERMINATED');
ALTER TABLE "contracts" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "contracts" ALTER COLUMN "status" TYPE "ContractStatus_new" USING ("status"::text::"ContractStatus_new");
ALTER TYPE "ContractStatus" RENAME TO "ContractStatus_old";
ALTER TYPE "ContractStatus_new" RENAME TO "ContractStatus";
DROP TYPE "ContractStatus_old";
ALTER TABLE "contracts" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
COMMIT;

-- DropForeignKey
ALTER TABLE "contracts" DROP CONSTRAINT "contracts_project_id_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_client_id_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_project_id_fkey";

-- DropForeignKey
ALTER TABLE "documents" DROP CONSTRAINT "documents_contract_id_fkey";

-- DropIndex
DROP INDEX "contracts_project_id_idx";

-- DropIndex
DROP INDEX "documents_entity_type_entity_id_idx";

-- AlterTable
ALTER TABLE "contracts" DROP COLUMN "amount",
DROP COLUMN "ends_at",
DROP COLUMN "project_id",
DROP COLUMN "signed_at",
DROP COLUMN "starts_at",
ADD COLUMN     "appendix_no" INTEGER,
ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "current_version_id" UUID,
ADD COLUMN     "deal_id" UUID NOT NULL,
ADD COLUMN     "kind" "ContractKind" NOT NULL DEFAULT 'CONTRACT',
ADD COLUMN     "parent_contract_id" UUID,
ADD COLUMN     "signed_by_id" UUID,
ADD COLUMN     "signed_document_url" VARCHAR(2000),
ADD COLUMN     "signed_on" DATE,
ADD COLUMN     "updated_by_id" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "number" SET DATA TYPE VARCHAR(100),
ALTER COLUMN "title" SET DATA TYPE VARCHAR(200);

-- AlterTable
ALTER TABLE "documents" DROP COLUMN "entity_id",
DROP COLUMN "entity_type",
ADD COLUMN     "contract_version_id" UUID,
ADD COLUMN     "deal_id" UUID,
ALTER COLUMN "type" SET DATA TYPE VARCHAR(50),
ALTER COLUMN "file_name" SET DATA TYPE VARCHAR(255),
ALTER COLUMN "storage_key" SET DATA TYPE VARCHAR(2000),
ALTER COLUMN "mime_type" SET DATA TYPE VARCHAR(100);

-- DropEnum
DROP TYPE "DocumentEntityType";

-- CreateTable
CREATE TABLE "contract_versions" (
    "id" UUID NOT NULL,
    "contract_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" "ContractVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "source_proposal_id" UUID,
    "currency" CHAR(3) NOT NULL DEFAULT 'KZT',
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "amount" DECIMAL(14,2) NOT NULL,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "starts_on" DATE,
    "ends_on" DATE,
    "period_length" INTEGER,
    "period_unit" "PeriodUnit",
    "external_url" VARCHAR(2000),
    "locked_at" TIMESTAMPTZ(3),
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "contract_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_items" (
    "id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "source" "ContractItemSource" NOT NULL,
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

    CONSTRAINT "contract_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contract_approvals" (
    "id" UUID NOT NULL,
    "contract_version_id" UUID NOT NULL,
    "approver_user_id" UUID NOT NULL,
    "approver_role" "Role" NOT NULL,
    "decision" "ContractApprovalDecision" NOT NULL,
    "comment" VARCHAR(2000),
    "decided_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contract_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_counters" (
    "direction_id" UUID NOT NULL,
    "kind" "DocumentCounterKind" NOT NULL DEFAULT 'CONTRACT',
    "year" SMALLINT NOT NULL,
    "last_value" INTEGER NOT NULL,

    CONSTRAINT "document_counters_pkey" PRIMARY KEY ("direction_id","kind","year")
);

-- CreateIndex
CREATE INDEX "ix_contract_versions_contract_deal" ON "contract_versions"("contract_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contract_versions_source_proposal" ON "contract_versions"("source_proposal_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contract_versions_created_by_id" ON "contract_versions"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_contract_versions_updated_by_id" ON "contract_versions"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_versions_version" ON "contract_versions"("contract_id", "version_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_versions_id_contract_id" ON "contract_versions"("id", "contract_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_service_id" ON "contract_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_package_id" ON "contract_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_work_unit_id" ON "contract_items"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_contract_items_parent" ON "contract_items"("parent_item_id", "contract_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_items_line_no" ON "contract_items"("contract_version_id", "line_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_items_id_version_id" ON "contract_items"("id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_contract_approvals_version_id" ON "contract_approvals"("contract_version_id", "created_at");

-- CreateIndex
CREATE INDEX "ix_contract_approvals_approver_id" ON "contract_approvals"("approver_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_id_client_id" ON "deals"("id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contracts_number" ON "contracts"("number");

-- CreateIndex
CREATE INDEX "ix_contracts_deal_client" ON "contracts"("deal_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_contracts_parent_deal" ON "contracts"("parent_contract_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_contracts_current_version" ON "contracts"("current_version_id", "id");

-- CreateIndex
CREATE INDEX "ix_contracts_signed_by_id" ON "contracts"("signed_by_id");

-- CreateIndex
CREATE INDEX "ix_contracts_created_by_id" ON "contracts"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_contracts_updated_by_id" ON "contracts"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contracts_id_deal_id" ON "contracts"("id", "deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contracts_appendix_no" ON "contracts"("parent_contract_id", "appendix_no");

-- CreateIndex
CREATE INDEX "ix_documents_client_id" ON "documents"("client_id");

-- CreateIndex
CREATE INDEX "ix_documents_contract_id" ON "documents"("contract_id");

-- CreateIndex
CREATE INDEX "ix_documents_deal_id" ON "documents"("deal_id");

-- CreateIndex
CREATE INDEX "ix_documents_contract_version_id" ON "documents"("contract_version_id");

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_deal_client" FOREIGN KEY ("deal_id", "client_id") REFERENCES "deals"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_parent_same_deal" FOREIGN KEY ("parent_contract_id", "deal_id") REFERENCES "contracts"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_current_version" FOREIGN KEY ("current_version_id", "id") REFERENCES "contract_versions"("id", "contract_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_signed_by_id" FOREIGN KEY ("signed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_contract_deal" FOREIGN KEY ("contract_id", "deal_id") REFERENCES "contracts"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_source_proposal" FOREIGN KEY ("source_proposal_id", "deal_id") REFERENCES "proposals"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_versions" ADD CONSTRAINT "fk_contract_versions_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_contract_version_id" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_package_id" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_items" ADD CONSTRAINT "fk_contract_items_parent" FOREIGN KEY ("parent_item_id", "contract_version_id") REFERENCES "contract_items"("id", "contract_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "contract_approvals" ADD CONSTRAINT "fk_contract_approvals_version_id" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contract_approvals" ADD CONSTRAINT "fk_contract_approvals_approver_id" FOREIGN KEY ("approver_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_counters" ADD CONSTRAINT "fk_document_counters_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "fk_documents_contract_version_id" FOREIGN KEY ("contract_version_id") REFERENCES "contract_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE contracts
  ADD CONSTRAINT ck_contracts_appendix CHECK (
    (kind = 'CONTRACT' AND parent_contract_id IS NULL AND appendix_no IS NULL)
    OR (kind = 'APPENDIX' AND parent_contract_id IS NOT NULL AND appendix_no IS NOT NULL AND appendix_no > 0 AND parent_contract_id <> id)),
  ADD CONSTRAINT ck_contracts_signed_fields CHECK (
    (status IN ('DRAFT','ON_APPROVAL') AND num_nonnulls(signed_by_id,signed_on,signed_document_url) = 0)
    OR (status IN ('SIGNED','COMPLETED') AND num_nonnulls(signed_by_id,signed_on,signed_document_url) = 3 AND current_version_id IS NOT NULL AND btrim(signed_document_url) <> '')
    OR (status = 'TERMINATED' AND (num_nonnulls(signed_by_id,signed_on,signed_document_url) = 0
      OR (num_nonnulls(signed_by_id,signed_on,signed_document_url) = 3 AND current_version_id IS NOT NULL AND btrim(signed_document_url) <> ''))));
ALTER TABLE contract_versions
  ADD CONSTRAINT ck_contract_versions_currency CHECK (currency ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT ck_contract_versions_fx_rate CHECK (
    (currency = 'KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL)
    OR (currency <> 'KZT' AND fx_rate IS NOT NULL AND fx_rate > 0 AND fx_rate_date IS NOT NULL)),
  ADD CONSTRAINT ck_contract_versions_amounts CHECK (amount >= 0 AND discount_amount >= 0),
  ADD CONSTRAINT ck_contract_versions_valid_period CHECK (starts_on IS NULL OR ends_on IS NULL OR ends_on >= starts_on),
  ADD CONSTRAINT ck_contract_versions_period CHECK (
    (period_length IS NULL AND period_unit IS NULL) OR (period_length IS NOT NULL AND period_length > 0 AND period_unit IS NOT NULL)),
  ADD CONSTRAINT ck_contract_versions_lock_state CHECK (
    (status = 'DRAFT') = (locked_at IS NULL)
    AND ((status IN ('APPROVED','SUPERSEDED')) = (approved_at IS NOT NULL))),
  ADD CONSTRAINT ck_contract_versions_version_no CHECK (version_no > 0);
ALTER TABLE contract_items
  ADD CONSTRAINT ck_contract_items_source CHECK (
    (source = 'SERVICE' AND service_id IS NOT NULL AND package_id IS NULL)
    OR (source = 'PACKAGE' AND package_id IS NOT NULL AND service_id IS NULL)
    OR (source = 'MANUAL' AND service_id IS NULL AND package_id IS NULL)),
  ADD CONSTRAINT ck_contract_items_volume CHECK (volume IS NULL OR (work_unit_id IS NOT NULL AND volume > 0)),
  ADD CONSTRAINT ck_contract_items_amounts CHECK (line_no > 0 AND quantity > 0 AND unit_price >= 0 AND total_price >= 0),
  ADD CONSTRAINT ck_contract_items_parent CHECK (parent_item_id IS NULL OR parent_item_id <> id);
ALTER TABLE contract_approvals
  ADD CONSTRAINT ck_contract_approvals_decision CHECK (
    (decision = 'PENDING') = (decided_at IS NULL)
    AND (decision <> 'REJECTED' OR (comment IS NOT NULL AND btrim(comment) <> ''))),
  ADD CONSTRAINT ck_contract_approvals_role CHECK (approver_role IN ('CEO','OPERATIONS_DIRECTOR'));
ALTER TABLE document_counters ADD CONSTRAINT ck_document_counters_value CHECK (last_value > 0 AND year BETWEEN 1900 AND 9999);
ALTER TABLE documents
  ADD CONSTRAINT ck_documents_binding CHECK (num_nonnulls(client_id,project_id,contract_id,deal_id,contract_version_id) >= 1),
  ADD CONSTRAINT ck_documents_size CHECK (size_bytes IS NULL OR size_bytes >= 0);

CREATE FUNCTION forbid_locked_contract_version_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.locked_at IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Locked contract version' USING ERRCODE = '23514', HINT = 'trg_contract_versions_locked';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','updated_at','updated_by_id','approved_at'])
       IS DISTINCT FROM
       (to_jsonb(OLD) - ARRAY['status','version','updated_at','updated_by_id','approved_at'])
       OR NOT (NEW.status = OLD.status
         OR (OLD.status = 'ON_APPROVAL' AND NEW.status IN ('APPROVED','REJECTED'))
         OR (OLD.status = 'APPROVED' AND NEW.status = 'SUPERSEDED'))
       OR (NOT (OLD.status = 'ON_APPROVAL' AND NEW.status = 'APPROVED')
         AND NEW.approved_at IS DISTINCT FROM OLD.approved_at)
    THEN
      RAISE EXCEPTION 'Locked contract version' USING ERRCODE = '23514', HINT = 'trg_contract_versions_locked';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contract_versions_locked BEFORE UPDATE OR DELETE ON contract_versions
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_contract_version_change();

CREATE FUNCTION forbid_locked_contract_item_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE locked timestamptz;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT locked_at INTO locked FROM contract_versions WHERE id = OLD.contract_version_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked contract item' USING ERRCODE = '23514', HINT = 'trg_contract_items_locked';
    END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT locked_at INTO locked FROM contract_versions WHERE id = NEW.contract_version_id FOR UPDATE;
    IF locked IS NOT NULL THEN
      RAISE EXCEPTION 'Locked contract item' USING ERRCODE = '23514', HINT = 'trg_contract_items_locked';
    END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER trg_contract_items_locked BEFORE INSERT OR UPDATE OR DELETE ON contract_items
  FOR EACH ROW EXECUTE FUNCTION forbid_locked_contract_item_change();

CREATE FUNCTION forbid_signed_contract_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.signed_on IS NOT NULL THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Signed contract' USING ERRCODE = '23514', HINT = 'trg_contracts_signed';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['status','version','updated_at','updated_by_id'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status','version','updated_at','updated_by_id']) THEN
      RAISE EXCEPTION 'Signed contract' USING ERRCODE = '23514', HINT = 'trg_contracts_signed';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_contracts_signed BEFORE UPDATE OR DELETE ON contracts
  FOR EACH ROW EXECUTE FUNCTION forbid_signed_contract_change();
