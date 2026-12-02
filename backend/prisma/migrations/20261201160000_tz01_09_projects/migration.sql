-- До запуска, §8.2: удаление старого фундамента только на пустых таблицах.
-- Блокирующие DDL допустимы до запуска; все четыре предохранителя выполняются до первого DDL.
-- squawk-ignore-file require-concurrent-index-creation, require-concurrent-index-deletion, adding-foreign-key-constraint, constraint-missing-not-valid, changing-column-type, ban-drop-column, ban-drop-constraint, ban-drop-table, ban-drop-type, ban-drop-default, renaming-object, adding-required-field, prefer-identity, ban-drop-not-null
SET lock_timeout = '5s';
SET statement_timeout = '60s';
DO $$
BEGIN
 IF EXISTS (SELECT 1 FROM project_services) THEN RAISE EXCEPTION 'project_services is not empty, see TZ01 plan section 8.2'; END IF;
 IF EXISTS (SELECT 1 FROM project_packages) THEN RAISE EXCEPTION 'project_packages is not empty, see TZ01 plan section 8.2'; END IF;
 IF EXISTS (SELECT 1 FROM project_assignments) THEN RAISE EXCEPTION 'project_assignments is not empty, see TZ01 plan section 8.2'; END IF;
 IF EXISTS (SELECT 1 FROM projects) THEN RAISE EXCEPTION 'projects is not empty, see TZ01 plan section 8.2'; END IF;
END $$;

-- CreateEnum
CREATE TYPE "ProjectPeriodStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED');

-- CreateEnum
CREATE TYPE "ProlongationResult" AS ENUM ('PENDING', 'EXTENDED', 'NOT_EXTENDED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "AssignmentStage" AS ENUM ('PRELIMINARY', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "AssignmentEndReason" AS ENUM ('COMPLETED', 'REPLACED', 'REMOVED', 'CONVERTED');

-- AlterEnum
BEGIN;
CREATE TYPE "ProjectStatus_new" AS ENUM ('LAUNCH', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'TERMINATED');
ALTER TABLE "projects" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "projects" ALTER COLUMN "status" TYPE "ProjectStatus_new" USING ("status"::text::"ProjectStatus_new");
ALTER TYPE "ProjectStatus" RENAME TO "ProjectStatus_old";
ALTER TYPE "ProjectStatus_new" RENAME TO "ProjectStatus";
DROP TYPE "ProjectStatus_old";
ALTER TABLE "projects" ALTER COLUMN "status" SET DEFAULT 'LAUNCH';
COMMIT;

-- DropForeignKey
ALTER TABLE "project_services" DROP CONSTRAINT "project_services_project_id_fkey";

-- DropForeignKey
ALTER TABLE "project_services" DROP CONSTRAINT "project_services_service_id_fkey";

-- DropForeignKey
ALTER TABLE "project_packages" DROP CONSTRAINT "project_packages_project_id_fkey";

-- DropForeignKey
ALTER TABLE "project_packages" DROP CONSTRAINT "project_packages_package_id_fkey";

-- DropForeignKey
ALTER TABLE "project_assignments" DROP CONSTRAINT "project_assignments_project_id_fkey";

-- DropForeignKey
ALTER TABLE "reporting_periods" DROP CONSTRAINT "reporting_periods_project_id_fkey";

-- DropForeignKey
ALTER TABLE "reports" DROP CONSTRAINT "reports_period_id_fkey";

-- DropForeignKey
ALTER TABLE "report_confirmations" DROP CONSTRAINT "report_confirmations_report_id_fkey";

-- DropForeignKey
ALTER TABLE "payment_schedule_items" DROP CONSTRAINT "payment_schedule_items_project_id_fkey";

-- DropIndex
DROP INDEX "project_assignments_project_id_employee_id_role_label_key";

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "closed_at" TIMESTAMPTZ(3),
ADD COLUMN     "complexity_level_id" UUID,
ADD COLUMN     "contract_id" UUID,
ADD COLUMN     "deal_id" UUID NOT NULL,
ADD COLUMN     "direction_id" UUID NOT NULL,
ADD COLUMN     "handed_over_at" TIMESTAMPTZ(3),
ADD COLUMN     "launched_at" TIMESTAMPTZ(3),
ADD COLUMN     "responsible_user_id" UUID,
ADD COLUMN     "updated_by_id" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "name" SET DATA TYPE VARCHAR(200),
ALTER COLUMN "code" SET DATA TYPE VARCHAR(50),
ALTER COLUMN "status" SET DEFAULT 'LAUNCH',
ALTER COLUMN "description" SET DATA TYPE VARCHAR(2000);

-- AlterTable
ALTER TABLE "project_assignments" DROP COLUMN "assigned_at",
DROP COLUMN "ended_at",
DROP COLUMN "is_active",
DROP COLUMN "rate_snapshot",
DROP COLUMN "rate_unit_snapshot",
DROP COLUMN "role_label",
ADD COLUMN     "assigned_by_id" UUID,
ADD COLUMN     "deal_id" UUID,
ADD COLUMN     "end_reason" "AssignmentEndReason",
ADD COLUMN     "project_role_id" UUID NOT NULL,
ADD COLUMN     "replaced_by_assignment_id" UUID,
ADD COLUMN     "source_assignment_id" UUID,
ADD COLUMN     "stage" "AssignmentStage" NOT NULL,
ADD COLUMN     "valid_from" DATE NOT NULL,
ADD COLUMN     "valid_to" DATE,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "project_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "reporting_periods" ADD COLUMN     "project_period_id" UUID;

-- DropTable
DROP TABLE "project_services";

-- DropTable
DROP TABLE "project_packages";

-- CreateTable
CREATE TABLE "project_scope_items" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "project_period_id" UUID NOT NULL,
    "contract_version_id" UUID,
    "contract_item_id" UUID,
    "service_id" UUID,
    "package_id" UUID,
    "work_unit_id" UUID,
    "name_snapshot" VARCHAR(200) NOT NULL,
    "billing_type" "ServiceType" NOT NULL,
    "planned_volume" DECIMAL(12,3),
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_price" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_scope_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_periods" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "deal_id" UUID NOT NULL,
    "seq_no" INTEGER NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "prolongation_due_on" DATE NOT NULL,
    "contract_version_id" UUID,
    "status" "ProjectPeriodStatus" NOT NULL DEFAULT 'PLANNED',
    "prolongation_result" "ProlongationResult" NOT NULL DEFAULT 'PENDING',
    "refusal_reason_id" UUID,
    "refusal_comment" VARCHAR(2000),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "previous_period_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "project_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_scope_item_assignments" (
    "scope_item_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "planned_volume" DECIMAL(12,3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_scope_item_assignments_pkey" PRIMARY KEY ("scope_item_id","assignment_id")
);

-- CreateIndex
CREATE INDEX "ix_scope_items_period_version" ON "project_scope_items"("project_period_id", "project_id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_contract_item" ON "project_scope_items"("contract_item_id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_project_id" ON "project_scope_items"("project_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_service_id" ON "project_scope_items"("service_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_package_id" ON "project_scope_items"("package_id");

-- CreateIndex
CREATE INDEX "ix_scope_items_work_unit_id" ON "project_scope_items"("work_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_scope_items_id_period_id" ON "project_scope_items"("id", "project_period_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_scope_items_id_project_id" ON "project_scope_items"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_previous_id" ON "project_periods"("previous_period_id");

-- CreateIndex
CREATE INDEX "ix_periods_project_deal" ON "project_periods"("project_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_periods_contract_version_deal" ON "project_periods"("contract_version_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_periods_refusal_reason_id" ON "project_periods"("refusal_reason_id");

-- CreateIndex
CREATE INDEX "ix_periods_decided_by_id" ON "project_periods"("decided_by_id");

-- CreateIndex
CREATE INDEX "ix_periods_created_by_id" ON "project_periods"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_periods_updated_by_id" ON "project_periods"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_periods_previous_project" ON "project_periods"("previous_period_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_project_seq" ON "project_periods"("project_id", "seq_no");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_id_project_id" ON "project_periods"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_periods_id_project_version" ON "project_periods"("id", "project_id", "contract_version_id");

-- CreateIndex
CREATE INDEX "ix_scope_assignments_item_project" ON "project_scope_item_assignments"("scope_item_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_scope_assignments_assignment_project" ON "project_scope_item_assignments"("assignment_id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_deals_project_context" ON "deals"("id", "direction_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_projects_deal_id" ON "projects"("deal_id");

-- CreateIndex
CREATE INDEX "ix_projects_deal_direction" ON "projects"("deal_id", "direction_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_projects_contract_deal" ON "projects"("contract_id", "deal_id");

-- CreateIndex
CREATE INDEX "ix_projects_direction_id" ON "projects"("direction_id");

-- CreateIndex
CREATE INDEX "ix_projects_responsible_id" ON "projects"("responsible_user_id");

-- CreateIndex
CREATE INDEX "ix_projects_complexity_direction" ON "projects"("complexity_level_id", "direction_id");

-- CreateIndex
CREATE INDEX "ix_projects_created_by_id" ON "projects"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_projects_updated_by_id" ON "projects"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_projects_id_deal_id" ON "projects"("id", "deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_contract_versions_id_deal_id" ON "contract_versions"("id", "deal_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_complexity_id_direction_id" ON "project_complexity_levels"("id", "direction_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_replaced_by" ON "project_assignments"("replaced_by_assignment_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_source" ON "project_assignments"("source_assignment_id");

-- CreateIndex
CREATE INDEX "ix_assignments_project_employee_role" ON "project_assignments"("project_id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_deal_employee_role" ON "project_assignments"("deal_id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_role_id" ON "project_assignments"("project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_source_context" ON "project_assignments"("source_assignment_id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_assignments_assigned_by_id" ON "project_assignments"("assigned_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_id_project_id" ON "project_assignments"("id", "project_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_assignments_source_context" ON "project_assignments"("id", "employee_id", "project_role_id");

-- CreateIndex
CREATE INDEX "ix_reporting_periods_project_period" ON "reporting_periods"("project_period_id", "project_id");

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_deal_direction" FOREIGN KEY ("deal_id", "direction_id", "client_id") REFERENCES "deals"("id", "direction_id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_contract_deal" FOREIGN KEY ("contract_id", "deal_id") REFERENCES "contracts"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_responsible_id" FOREIGN KEY ("responsible_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_complexity_direction" FOREIGN KEY ("complexity_level_id", "direction_id") REFERENCES "project_complexity_levels"("id", "direction_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "projects" ADD CONSTRAINT "fk_projects_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_project_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_period_project" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_period_version" FOREIGN KEY ("project_period_id", "project_id", "contract_version_id") REFERENCES "project_periods"("id", "project_id", "contract_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_contract_item" FOREIGN KEY ("contract_item_id", "contract_version_id") REFERENCES "contract_items"("id", "contract_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_package_id" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_scope_items" ADD CONSTRAINT "fk_scope_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_project_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_deal_id" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_assigned_by_id" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_replacement_id" FOREIGN KEY ("replaced_by_assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_source_employee_role" FOREIGN KEY ("source_assignment_id", "employee_id", "project_role_id") REFERENCES "project_assignments"("id", "employee_id", "project_role_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reporting_periods" ADD CONSTRAINT "fk_reporting_periods_project_period" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "reporting_periods" ADD CONSTRAINT "reporting_periods_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "reporting_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_confirmations" ADD CONSTRAINT "report_confirmations_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_schedule_items" ADD CONSTRAINT "payment_schedule_items_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_project_deal" FOREIGN KEY ("project_id", "deal_id") REFERENCES "projects"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_contract_version_deal" FOREIGN KEY ("contract_version_id", "deal_id") REFERENCES "contract_versions"("id", "deal_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_refusal_reason_id" FOREIGN KEY ("refusal_reason_id") REFERENCES "prolongation_refusal_reasons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_decided_by_id" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_updated_by_id" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_periods" ADD CONSTRAINT "fk_periods_previous_project" FOREIGN KEY ("previous_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_item_assignments" ADD CONSTRAINT "fk_scope_assignments_item_project" FOREIGN KEY ("scope_item_id", "project_id") REFERENCES "project_scope_items"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "project_scope_item_assignments" ADD CONSTRAINT "fk_scope_assignments_assignment_project" FOREIGN KEY ("assignment_id", "project_id") REFERENCES "project_assignments"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Инварианты §5.4: даты периодов включительны; назначения используют [from,to).
ALTER TABLE projects ADD CONSTRAINT ck_projects_dates CHECK (
  (start_date IS NULL AND end_date IS NULL) OR (start_date IS NOT NULL AND end_date IS NOT NULL AND end_date >= start_date)),
  ADD CONSTRAINT ck_projects_lifecycle CHECK ((status NOT IN ('COMPLETED','TERMINATED') OR closed_at IS NOT NULL) AND (status <> 'ACTIVE' OR launched_at IS NOT NULL));
ALTER TABLE project_periods
  ADD CONSTRAINT ck_project_periods_valid_dates CHECK (ends_on >= starts_on AND prolongation_due_on < ends_on AND seq_no > 0),
  ADD CONSTRAINT ck_project_periods_refusal_reason CHECK ((prolongation_result = 'NOT_EXTENDED' AND refusal_reason_id IS NOT NULL) OR (prolongation_result <> 'NOT_EXTENDED' AND refusal_reason_id IS NULL)),
  ADD CONSTRAINT ck_project_periods_decision CHECK ((prolongation_result = 'PENDING' AND decided_at IS NULL AND decided_by_id IS NULL) OR (prolongation_result <> 'PENDING' AND decided_at IS NOT NULL AND decided_by_id IS NOT NULL)),
  ADD CONSTRAINT ck_project_periods_previous CHECK (previous_period_id IS NULL OR previous_period_id <> id),
  ADD CONSTRAINT ex_project_periods_no_overlap EXCLUDE USING gist (project_id WITH =, daterange(starts_on,ends_on,'[]') WITH &&);
ALTER TABLE project_scope_items
  ADD CONSTRAINT ck_scope_items_source CHECK (num_nonnulls(service_id,package_id) <= 1 AND (contract_item_id IS NULL OR contract_version_id IS NOT NULL)),
  ADD CONSTRAINT ck_scope_items_volume CHECK (planned_volume IS NULL OR (planned_volume > 0 AND work_unit_id IS NOT NULL)),
  ADD CONSTRAINT ck_scope_items_amounts CHECK (quantity > 0 AND unit_price >= 0 AND total_price >= 0);
ALTER TABLE project_assignments
  ADD CONSTRAINT ck_assignments_single_binding CHECK ((stage='PRELIMINARY' AND deal_id IS NOT NULL AND project_id IS NULL) OR (stage='CONFIRMED' AND project_id IS NOT NULL AND deal_id IS NULL)),
  ADD CONSTRAINT ck_assignments_period CHECK (valid_to IS NULL OR valid_to > valid_from OR (valid_to=valid_from AND end_reason IS NOT NULL)),
  ADD CONSTRAINT ck_assignments_end CHECK ((end_reason IS NULL OR valid_to IS NOT NULL) AND (replaced_by_assignment_id IS NULL OR (end_reason='REPLACED' AND replaced_by_assignment_id<>id)) AND (source_assignment_id IS NULL OR (stage='CONFIRMED' AND source_assignment_id<>id))),
  ADD CONSTRAINT ex_assignments_no_overlap EXCLUDE USING gist (project_id WITH =,employee_id WITH =,project_role_id WITH =,daterange(valid_from,valid_to,'[)') WITH &&) WHERE (project_id IS NOT NULL),
  ADD CONSTRAINT ex_preliminary_assignments_no_overlap EXCLUDE USING gist (deal_id WITH =,employee_id WITH =,project_role_id WITH =,daterange(valid_from,valid_to,'[)') WITH &&) WHERE (deal_id IS NOT NULL);
ALTER TABLE project_scope_item_assignments ADD CONSTRAINT ck_scope_assignments_volume CHECK (planned_volume IS NULL OR planned_volume > 0);

CREATE FUNCTION protect_project_assignment_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target project_assignments; source_deal uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE='23514',HINT='trg_assignments_history'; END IF;
 IF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['valid_to','end_reason','replaced_by_assignment_id','version','updated_at']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['valid_to','end_reason','replaced_by_assignment_id','version','updated_at'])
     OR (OLD.end_reason IS NOT NULL AND (NEW.end_reason IS DISTINCT FROM OLD.end_reason OR NEW.valid_to IS DISTINCT FROM OLD.valid_to))
     OR (OLD.replaced_by_assignment_id IS NOT NULL AND NEW.replaced_by_assignment_id IS DISTINCT FROM OLD.replaced_by_assignment_id)
     OR (NEW.valid_to IS DISTINCT FROM OLD.valid_to AND NEW.end_reason IS NULL)
   THEN RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE='23514',HINT='trg_assignments_history'; END IF;
 END IF;
 IF NEW.replaced_by_assignment_id IS NOT NULL THEN
   SELECT * INTO target FROM project_assignments WHERE id=NEW.replaced_by_assignment_id;
   IF target.project_id IS DISTINCT FROM NEW.project_id OR target.deal_id IS DISTINCT FROM NEW.deal_id THEN
     RAISE EXCEPTION 'Replacement is in another context' USING ERRCODE='23514',HINT='trg_assignments_history';
   END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.source_assignment_id IS NOT NULL THEN
   SELECT deal_id INTO source_deal FROM projects WHERE id=NEW.project_id;
   IF NOT EXISTS (SELECT 1 FROM project_assignments WHERE id=NEW.source_assignment_id AND stage='PRELIMINARY' AND deal_id=source_deal) THEN
     RAISE EXCEPTION 'Conversion is in another deal' USING ERRCODE='23514',HINT='trg_assignments_history';
   END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_assignments_history BEFORE INSERT OR UPDATE OR DELETE ON project_assignments FOR EACH ROW EXECUTE FUNCTION protect_project_assignment_history();

CREATE FUNCTION protect_project_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.direction_id,NEW.client_id,NEW.contract_id) IS DISTINCT FROM (OLD.deal_id,OLD.direction_id,OLD.client_id,OLD.contract_id) THEN
   RAISE EXCEPTION 'Project origin is immutable' USING ERRCODE='23514',HINT='trg_projects_origin';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_projects_origin BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION protect_project_origin();

CREATE FUNCTION protect_project_period_chain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.previous_period_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM project_periods WHERE id=NEW.previous_period_id AND project_id=NEW.project_id AND seq_no<NEW.seq_no AND ends_on<NEW.starts_on) THEN
   RAISE EXCEPTION 'Invalid period chain' USING ERRCODE='23514',HINT='ck_project_periods_previous';
 END IF;
 IF TG_OP='UPDATE' AND OLD.prolongation_result <> 'PENDING' AND
   (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Period decision is immutable' USING ERRCODE='23514',HINT='trg_periods_chain';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_periods_chain BEFORE INSERT OR UPDATE ON project_periods FOR EACH ROW EXECUTE FUNCTION protect_project_period_chain();
