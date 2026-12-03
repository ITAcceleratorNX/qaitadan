-- Атомарная миграция до запуска (§8). Старые начисления обязаны быть пустыми;
-- остальные записи сохраняются. FK валидируются в этой транзакции, блокировки ограничены.
-- squawk-ignore-file require-concurrent-index-deletion, adding-foreign-key-constraint, constraint-missing-not-valid, changing-column-type, ban-drop-column, ban-drop-constraint, adding-required-field, ban-drop-not-null
-- До запуска нет подтверждённых начислений (§8.2). Прерываемся ДО DDL,
-- если в старом фундаменте появились данные: нужен согласованный перенос.
BEGIN;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='30s';
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM accruals) THEN
  RAISE EXCEPTION 'FINANCE_MIGRATION_BLOCKED: accruals is not empty; review §8 before migration';
 END IF;
END $$;

-- CreateEnum
CREATE TYPE "AccrualKind" AS ENUM ('SALARY', 'PROJECT_RATE', 'PER_UNIT', 'BONUS', 'MANUAL', 'REVERSAL');

-- CreateEnum
CREATE TYPE "AccrualStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FinancialParameterStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- DropForeignKey
ALTER TABLE "accruals" DROP CONSTRAINT "accruals_period_id_fkey";

-- DropIndex
DROP INDEX "accruals_employee_id_idx";

-- DropIndex
DROP INDEX "accruals_project_id_period_id_idx";

-- AlterTable
ALTER TABLE "accruals" DROP COLUMN "period_id",
ADD COLUMN     "accrual_month" DATE NOT NULL,
ADD COLUMN     "amount_kzt" DECIMAL(14,2) NOT NULL,
ADD COLUMN     "approved_at" TIMESTAMPTZ(3),
ADD COLUMN     "approved_by_id" UUID,
ADD COLUMN     "created_by_id" UUID NOT NULL,
ADD COLUMN     "currency" VARCHAR(3) NOT NULL,
ADD COLUMN     "fx_rate" DECIMAL(18,6),
ADD COLUMN     "fx_rate_date" DATE,
ADD COLUMN     "idempotency_key" VARCHAR(300) NOT NULL,
ADD COLUMN     "payment_term_snapshot" JSONB,
ADD COLUMN     "kind" "AccrualKind" NOT NULL,
ADD COLUMN     "payment_term_id" UUID,
ADD COLUMN     "project_period_id" UUID,
ADD COLUMN     "reporting_period_id" UUID,
ADD COLUMN     "reverses_accrual_id" UUID,
ADD COLUMN     "status" "AccrualStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "task_acceptance_id" UUID,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "project_id" DROP NOT NULL,
ALTER COLUMN "comment" SET DATA TYPE VARCHAR(2000);

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT';

-- CreateTable
CREATE TABLE "financial_parameter_sets" (
    "id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "direction_id" UUID,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "status" "FinancialParameterStatus" NOT NULL DEFAULT 'DRAFT',
    "planned_projects_count" INTEGER NOT NULL,
    "avg_agency_check" DECIMAL(14,2) NOT NULL,
    "tax_rate" DECIMAL(9,6) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "financial_parameter_sets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_expense_items" (
    "id" UUID NOT NULL,
    "parameter_set_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "category" VARCHAR(100) NOT NULL,
    "employee_id" UUID,
    "monthly_amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "admin_expense_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "economics_calculations" (
    "line_count" integer NOT NULL DEFAULT 0,
    "id" UUID NOT NULL,
    "proposal_id" UUID,
    "project_period_id" UUID,
    "parameter_set_id" UUID NOT NULL,
    "check_amount" DECIMAL(14,2) NOT NULL,
    "tax_rate" DECIMAL(9,6) NOT NULL,
    "planned_projects_count" INTEGER NOT NULL,
    "avg_agency_check" DECIMAL(14,2) NOT NULL,
    "planned_revenue" DECIMAL(14,2) NOT NULL,
    "admin_expenses_total" DECIMAL(14,2) NOT NULL,
    "fot_total" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL,
    "admin_share" DECIMAL(14,2) NOT NULL,
    "margin" DECIMAL(14,2) NOT NULL,
    "margin_pct" DECIMAL(18,10),
    "formula_version" VARCHAR(50) NOT NULL,
    "calculated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calculated_by_id" UUID NOT NULL,

    CONSTRAINT "economics_calculations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "economics_fot_lines" (
    "id" UUID NOT NULL,
    "calculation_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "employee_id" UUID,
    "participates" BOOLEAN NOT NULL,
    "salary" DECIMAL(14,2) NOT NULL,
    "planned_projects" DECIMAL(14,3) NOT NULL,
    "rate_per_project" DECIMAL(14,2) NOT NULL,
    "fixed_share" DECIMAL(24,10) NOT NULL,
    "line_total" DECIMAL(24,10) NOT NULL,

    CONSTRAINT "economics_fot_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "expenses" (
    "id" UUID NOT NULL,
    "direction_id" UUID,
    "project_id" UUID,
    "category" VARCHAR(100) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "fx_rate" DECIMAL(18,6),
    "fx_rate_date" DATE,
    "amount_kzt" DECIMAL(14,2) NOT NULL,
    "incurred_on" DATE NOT NULL,
    "description" VARCHAR(2000),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "expenses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_fin_params_direction" ON "financial_parameter_sets"("direction_id");

-- CreateIndex
CREATE INDEX "ix_fin_params_creator" ON "financial_parameter_sets"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_fin_params_approver" ON "financial_parameter_sets"("approved_by_id");

-- CreateIndex
CREATE INDEX "ix_admin_expenses_parameters" ON "admin_expense_items"("parameter_set_id");

-- CreateIndex
CREATE INDEX "ix_admin_expenses_employee" ON "admin_expense_items"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_economics_proposal" ON "economics_calculations"("proposal_id");

-- CreateIndex
CREATE INDEX "ix_economics_project_period" ON "economics_calculations"("project_period_id");

-- CreateIndex
CREATE INDEX "ix_economics_parameters" ON "economics_calculations"("parameter_set_id");

-- CreateIndex
CREATE INDEX "ix_economics_actor" ON "economics_calculations"("calculated_by_id");

-- CreateIndex
CREATE INDEX "ix_economics_lines_calculation" ON "economics_fot_lines"("calculation_id");

-- CreateIndex
CREATE INDEX "ix_economics_lines_role" ON "economics_fot_lines"("project_role_id");

-- CreateIndex
CREATE INDEX "ix_economics_lines_employee" ON "economics_fot_lines"("employee_id");

-- CreateIndex
CREATE INDEX "ix_expenses_direction" ON "expenses"("direction_id");

-- CreateIndex
CREATE INDEX "ix_expenses_project" ON "expenses"("project_id");

-- CreateIndex
CREATE INDEX "ix_expenses_actor" ON "expenses"("created_by_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_payment_terms_id_employee" ON "payment_terms"("id", "employee_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_reporting_periods_id_project" ON "reporting_periods"("id", "project_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_accruals_reversal" ON "accruals"("reverses_accrual_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_accruals_idempotency_key" ON "accruals"("idempotency_key");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_employee_month" ON "accruals"("employee_id", "accrual_month");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_project_month" ON "accruals"("project_id", "accrual_month");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_reporting_project" ON "accruals"("reporting_period_id", "project_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_period_project" ON "accruals"("project_period_id", "project_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_term_employee" ON "accruals"("payment_term_id", "employee_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_acceptance_employee" ON "accruals"("task_acceptance_id", "employee_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_creator" ON "accruals"("created_by_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_accruals_approver" ON "accruals"("approved_by_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_payments_reporting_period" ON "payments"("period_id");

-- CreateIndex
-- До запуска: предохранитель и атомарный DDL; рабочей базы нет (§8).
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_task_acceptances_id_employee" ON "task_acceptances"("id", "employee_id");

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_reporting_project" FOREIGN KEY ("reporting_period_id", "project_id") REFERENCES "reporting_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_period_project" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_term_employee" FOREIGN KEY ("payment_term_id", "employee_id") REFERENCES "payment_terms"("id", "employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "fk_accruals_acceptance_employee" FOREIGN KEY ("task_acceptance_id", "employee_id") REFERENCES "task_acceptances"("id", "employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_reverses_accrual_id_fkey" FOREIGN KEY ("reverses_accrual_id") REFERENCES "accruals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accruals" ADD CONSTRAINT "accruals_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_parameter_sets" ADD CONSTRAINT "financial_parameter_sets_direction_id_fkey" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_parameter_sets" ADD CONSTRAINT "financial_parameter_sets_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "financial_parameter_sets" ADD CONSTRAINT "financial_parameter_sets_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_expense_items" ADD CONSTRAINT "admin_expense_items_parameter_set_id_fkey" FOREIGN KEY ("parameter_set_id") REFERENCES "financial_parameter_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_expense_items" ADD CONSTRAINT "admin_expense_items_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_proposal_id_fkey" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_project_period_id_fkey" FOREIGN KEY ("project_period_id") REFERENCES "project_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_parameter_set_id_fkey" FOREIGN KEY ("parameter_set_id") REFERENCES "financial_parameter_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_calculations" ADD CONSTRAINT "economics_calculations_calculated_by_id_fkey" FOREIGN KEY ("calculated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_fot_lines" ADD CONSTRAINT "economics_fot_lines_calculation_id_fkey" FOREIGN KEY ("calculation_id") REFERENCES "economics_calculations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_fot_lines" ADD CONSTRAINT "economics_fot_lines_project_role_id_fkey" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "economics_fot_lines" ADD CONSTRAINT "economics_fot_lines_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_direction_id_fkey" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE financial_parameter_sets
 ADD CONSTRAINT ck_fin_params_active_nonzero CHECK (status <> 'ACTIVE' OR (planned_projects_count>0 AND avg_agency_check>0)),
 ADD CONSTRAINT ck_fin_params_values CHECK (version_no>0 AND version>0 AND planned_projects_count>=0 AND avg_agency_check>=0 AND avg_agency_check <> 'NaN'::numeric AND tax_rate BETWEEN 0 AND 1),
 ADD CONSTRAINT ck_fin_params_dates CHECK (effective_to IS NULL OR effective_to>=effective_from),
 ADD CONSTRAINT ck_fin_params_approval CHECK ((approved_by_id IS NULL)=(approved_at IS NULL) AND (status='DRAFT' OR approved_at IS NOT NULL));
CREATE UNIQUE INDEX uq_fin_params_version ON financial_parameter_sets(coalesce(direction_id,'00000000-0000-0000-0000-000000000000'::uuid),version_no);
CREATE UNIQUE INDEX uq_fin_params_active ON financial_parameter_sets(coalesce(direction_id,'00000000-0000-0000-0000-000000000000'::uuid)) WHERE status='ACTIVE';
ALTER TABLE admin_expense_items ADD CONSTRAINT ck_admin_expenses_amount CHECK (monthly_amount>=0 AND monthly_amount <> 'NaN'::numeric);
ALTER TABLE economics_calculations
 ADD CONSTRAINT ck_economics_single_target CHECK (num_nonnulls(proposal_id,project_period_id)=1),
 ADD CONSTRAINT ck_economics_values CHECK (line_count>=0 AND check_amount>=0 AND tax_rate BETWEEN 0 AND 1 AND planned_projects_count>0 AND avg_agency_check>0 AND planned_revenue>0 AND admin_expenses_total>=0 AND fot_total>=0 AND tax_amount>=0 AND admin_share>=0 AND avg_agency_check<>'NaN'::numeric AND (margin_pct IS NULL OR margin_pct<>'NaN'::numeric) AND check_amount<>'NaN'::numeric AND planned_revenue<>'NaN'::numeric AND admin_expenses_total<>'NaN'::numeric AND fot_total<>'NaN'::numeric AND tax_amount<>'NaN'::numeric AND admin_share<>'NaN'::numeric AND margin<>'NaN'::numeric AND btrim(formula_version)<>''),
 ADD CONSTRAINT ck_economics_zero_check CHECK ((check_amount=0 AND margin_pct IS NULL) OR (check_amount>0 AND margin_pct IS NOT NULL));
ALTER TABLE economics_fot_lines ADD CONSTRAINT ck_economics_lines_values CHECK (salary>=0 AND planned_projects>=0 AND rate_per_project>=0 AND fixed_share>=0 AND line_total>=0 AND salary<>'NaN'::numeric AND planned_projects<>'NaN'::numeric AND rate_per_project<>'NaN'::numeric AND fixed_share<>'NaN'::numeric AND line_total<>'NaN'::numeric);
ALTER TABLE accruals
 ADD CONSTRAINT ck_accruals_salary_not_project CHECK (kind<>'SALARY' OR (project_id IS NULL AND project_period_id IS NULL AND reporting_period_id IS NULL AND task_acceptance_id IS NULL)),
 ADD CONSTRAINT ck_accruals_unit_acceptance CHECK (kind<>'PER_UNIT' OR (task_acceptance_id IS NOT NULL AND project_id IS NOT NULL)),
 ADD CONSTRAINT ck_accruals_project_rate CHECK (kind<>'PROJECT_RATE' OR project_id IS NOT NULL),
 ADD CONSTRAINT ck_accruals_month CHECK (extract(day FROM accrual_month)=1),
 ADD CONSTRAINT ck_accruals_binding CHECK ((project_period_id IS NULL AND reporting_period_id IS NULL) OR project_id IS NOT NULL),
 ADD CONSTRAINT ck_accruals_approval CHECK ((approved_by_id IS NULL)=(approved_at IS NULL) AND (status NOT IN ('APPROVED','PAID') OR approved_at IS NOT NULL)),
 ADD CONSTRAINT ck_accruals_version CHECK (version>0),
 ADD CONSTRAINT ck_accruals_key CHECK (btrim(idempotency_key)<>''),
 ADD CONSTRAINT ck_accruals_reversal CHECK ((kind='REVERSAL' AND reverses_accrual_id IS NOT NULL AND amount<0 AND comment IS NOT NULL AND btrim(comment)<>'') OR (kind<>'REVERSAL' AND reverses_accrual_id IS NULL AND amount>=0)),
 ADD CONSTRAINT ck_accruals_currency CHECK (currency ~ '^[A-Z]{3}$'),
 ADD CONSTRAINT ck_accruals_fx_rate CHECK ((currency='KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL) OR (currency<>'KZT' AND fx_rate IS NOT NULL AND fx_rate>0 AND fx_rate<>'NaN'::numeric AND fx_rate_date IS NOT NULL)),
 ADD CONSTRAINT ck_accruals_amount_kzt CHECK (amount_kzt=round(amount*coalesce(fx_rate,1),2) AND amount<>'NaN'::numeric);
-- Детерминированный ключ не заменяет уникальность самого основания.
-- До запуска accruals пустая по предохранителю выше.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_accruals_salary_month ON accruals(employee_id,accrual_month) WHERE kind='SALARY' AND status<>'CANCELLED';
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_accruals_accepted_unit ON accruals(task_acceptance_id) WHERE kind='PER_UNIT' AND status<>'CANCELLED';
ALTER TABLE expenses
 ADD CONSTRAINT ck_expenses_currency CHECK (currency ~ '^[A-Z]{3}$'),
 ADD CONSTRAINT ck_expenses_amount CHECK (amount>=0),
 ADD CONSTRAINT ck_expenses_fx_rate CHECK ((currency='KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL) OR (currency<>'KZT' AND fx_rate IS NOT NULL AND fx_rate>0 AND fx_rate<>'NaN'::numeric AND fx_rate_date IS NOT NULL)),
 ADD CONSTRAINT ck_expenses_amount_kzt CHECK (amount_kzt=round(amount*coalesce(fx_rate,1),2) AND amount<>'NaN'::numeric);
ALTER TABLE invoices ADD CONSTRAINT ck_invoices_currency CHECK (currency ~ '^[A-Z]{3}$');
ALTER TABLE payments ADD CONSTRAINT ck_payments_currency CHECK (currency ~ '^[A-Z]{3}$');

CREATE FUNCTION protect_financial_parameters() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND OLD.status<>'DRAFT' THEN
  RAISE EXCEPTION 'Financial parameters are immutable' USING ERRCODE='23514',HINT='trg_fin_params_locked';
 END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'DRAFT' AND
  (OLD.status<>'ACTIVE' OR NEW.status<>'ARCHIVED' OR
   (to_jsonb(OLD)-'status'-'version'-'updated_at') IS DISTINCT FROM (to_jsonb(NEW)-'status'-'version'-'updated_at')) THEN
  RAISE EXCEPTION 'Financial parameters are immutable' USING ERRCODE='23514',HINT='trg_fin_params_locked';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_fin_params_locked BEFORE UPDATE OR DELETE ON financial_parameter_sets FOR EACH ROW EXECUTE FUNCTION protect_financial_parameters();
CREATE FUNCTION protect_admin_expenses() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_id uuid;
BEGIN
 parent_id:=CASE WHEN TG_OP='DELETE' THEN OLD.parameter_set_id ELSE NEW.parameter_set_id END;
 -- Сначала блокируем владельца: изменение строк не гоняется с активацией набора.
 PERFORM 1 FROM financial_parameter_sets WHERE id=parent_id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM financial_parameter_sets WHERE id=parent_id AND status<>'DRAFT') OR
  (TG_OP='UPDATE' AND NEW.parameter_set_id<>OLD.parameter_set_id) THEN
  RAISE EXCEPTION 'Administrative expense snapshot is locked' USING ERRCODE='23514',HINT='trg_admin_expenses_locked';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_admin_expenses_locked BEFORE INSERT OR UPDATE OR DELETE ON admin_expense_items FOR EACH ROW EXECUTE FUNCTION protect_admin_expenses();
CREATE FUNCTION protect_economics_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Economics snapshot is immutable' USING ERRCODE='23514',HINT='trg_economics_immutable';
END $$;
CREATE TRIGGER trg_economics_immutable BEFORE UPDATE OR DELETE ON economics_calculations FOR EACH ROW EXECUTE FUNCTION protect_economics_snapshot();
CREATE TRIGGER trg_economics_lines_immutable BEFORE UPDATE OR DELETE ON economics_fot_lines FOR EACH ROW EXECUTE FUNCTION protect_economics_snapshot();

CREATE FUNCTION protect_accrual() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source accruals; acceptance task_acceptances; parent_project uuid; term payment_terms;
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Accrual deletion is forbidden' USING ERRCODE='23514',HINT='trg_accruals_locked';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (OLD.idempotency_key,OLD.employee_id,OLD.kind,OLD.created_by_id,OLD.created_at) IS DISTINCT FROM
     (NEW.idempotency_key,NEW.employee_id,NEW.kind,NEW.created_by_id,NEW.created_at) OR
   (OLD.status IN ('APPROVED','PAID','CANCELLED') AND
    (OLD.status<>'APPROVED' OR NEW.status<>'PAID' OR
     (to_jsonb(OLD)-'status'-'version'-'updated_at') IS DISTINCT FROM (to_jsonb(NEW)-'status'-'version'-'updated_at'))) THEN
   RAISE EXCEPTION 'Accrual is immutable' USING ERRCODE='23514',HINT='trg_accruals_locked';
  END IF;
 END IF;
 IF NEW.payment_term_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.payment_term_id IS DISTINCT FROM OLD.payment_term_id) THEN
  SELECT * INTO term FROM payment_terms WHERE id=NEW.payment_term_id FOR SHARE;
  IF term.id IS NULL OR term.employee_id<>NEW.employee_id OR term.currency<>NEW.currency OR
   (NEW.kind='SALARY' AND term.scheme NOT IN ('FIXED','FIXED_PLUS_PER_PROJECT')) OR
   (NEW.kind='PROJECT_RATE' AND term.scheme NOT IN ('PER_PROJECT','FIXED_PLUS_PER_PROJECT')) OR
   (NEW.kind='PER_UNIT' AND term.scheme<>'PER_UNIT') THEN
   RAISE EXCEPTION 'Payment terms do not match' USING ERRCODE='23514',HINT='ck_accruals_term_source';
  END IF;
  NEW.payment_term_snapshot:=jsonb_build_object('scheme',term.scheme,'fixedAmount',term.fixed_amount::text,'perProjectAmount',term.per_project_amount::text,'unitRate',term.unit_rate::text,'workUnitId',term.work_unit_id,'currency',term.currency);
 END IF;
 IF TG_OP='UPDATE' AND NEW.payment_term_id IS NOT DISTINCT FROM OLD.payment_term_id THEN
  NEW.payment_term_snapshot:=OLD.payment_term_snapshot;
 END IF;
 IF NEW.payment_term_id IS NULL THEN NEW.payment_term_snapshot:=NULL; END IF;
 IF NEW.task_acceptance_id IS NOT NULL THEN
  SELECT * INTO acceptance FROM task_acceptances WHERE id=NEW.task_acceptance_id;
  SELECT project_id INTO parent_project FROM tasks WHERE id=acceptance.task_id;
  IF (NEW.kind='PER_UNIT' AND NEW.payment_term_id IS NOT NULL AND (NEW.payment_term_snapshot->>'workUnitId') IS DISTINCT FROM acceptance.work_unit_id::text) OR acceptance.id IS NULL OR (NEW.kind='PER_UNIT' AND (acceptance.work_unit_id IS NULL OR acceptance.accepted_volume<=0)) OR acceptance.employee_id<>NEW.employee_id OR parent_project IS DISTINCT FROM NEW.project_id OR
     acceptance.project_period_id IS DISTINCT FROM NEW.project_period_id THEN
   RAISE EXCEPTION 'Accrual acceptance does not match' USING ERRCODE='23514',HINT='ck_accruals_acceptance_source';
  END IF;
 END IF;
 IF NEW.kind='REVERSAL' THEN
  SELECT * INTO source FROM accruals WHERE id=NEW.reverses_accrual_id FOR UPDATE;
  IF source.id IS NULL OR source.kind='REVERSAL' OR source.status NOT IN ('APPROVED','PAID') OR
   (NEW.employee_id,NEW.project_id,NEW.project_period_id,NEW.reporting_period_id,NEW.payment_term_id,NEW.task_acceptance_id,NEW.currency,NEW.fx_rate,NEW.fx_rate_date,NEW.amount,NEW.amount_kzt)
   IS DISTINCT FROM (source.employee_id,source.project_id,source.project_period_id,source.reporting_period_id,source.payment_term_id,source.task_acceptance_id,source.currency,source.fx_rate,source.fx_rate_date,-source.amount,-source.amount_kzt) THEN
   RAISE EXCEPTION 'Reversal must match the original accrual' USING ERRCODE='23514',HINT='ck_accruals_reversal_source';
  END IF;
  NEW.payment_term_snapshot:=source.payment_term_snapshot;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_accruals_locked BEFORE INSERT OR UPDATE OR DELETE ON accruals FOR EACH ROW EXECUTE FUNCTION protect_accrual();

ALTER TABLE payment_schedule_items ADD COLUMN currency varchar(3) NOT NULL DEFAULT 'KZT';
ALTER TABLE payment_schedule_items ADD CONSTRAINT ck_schedule_currency CHECK (currency ~ '^[A-Z]{3}$');
-- Состав строк тоже принадлежит снимку: после коммита нельзя дописать новую роль.
CREATE FUNCTION check_economics_lines() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; snapshot economics_calculations; actual_count bigint; actual_total numeric;
BEGIN
 IF TG_TABLE_NAME='economics_calculations' THEN target:=NEW.id; ELSE target:=NEW.calculation_id; END IF;
 SELECT * INTO snapshot FROM economics_calculations WHERE id=target;
 SELECT count(*),coalesce(sum(line_total),0) INTO actual_count,actual_total FROM economics_fot_lines WHERE calculation_id=target;
 IF actual_count<>snapshot.line_count OR round(actual_total,2)<>snapshot.fot_total THEN
  RAISE EXCEPTION 'Economics lines do not match snapshot' USING ERRCODE='23514',HINT='ck_economics_lines_snapshot';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_economics_lines_required AFTER INSERT ON economics_calculations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_economics_lines();
CREATE CONSTRAINT TRIGGER trg_economics_lines_count AFTER INSERT ON economics_fot_lines DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_economics_lines();
COMMIT;
