-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, ban-drop-constraint, require-enum-value-ordering
-- Новые таблицы пусты, в accruals до запуска нет реальных данных (§8 плана ТЗ №1): индексы и
-- ограничения создаются мгновенно.
-- Ведомости Production, закрытие месяца и переносы (ADR-37).
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ─── Источники изменений: новые значения здесь только объявлены ─────────────

ALTER TYPE "PayrollChangeSource" ADD VALUE IF NOT EXISTS 'SALARY_DIRECTION';
ALTER TYPE "PayrollChangeSource" ADD VALUE IF NOT EXISTS 'CARRYOVER';

-- ─── Направление общего оклада ───────────────────────────────────────────────

-- С какого месяца оклад сотрудника нескольких направлений входит в ведомость одного из них.
-- Записи только добавляются: для месяца действует последняя начатая, при равном начале — новая.
CREATE TABLE "salary_statement_directions" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "effective_month" DATE NOT NULL,
    "version_no" INTEGER NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "salary_statement_directions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_salary_directions_month" CHECK ("effective_month" = date_trunc('month', "effective_month")::date),
    CONSTRAINT "ck_salary_directions_version" CHECK ("version_no" >= 1),
    CONSTRAINT "ck_salary_directions_reason" CHECK (btrim("reason") <> ''),
    CONSTRAINT "fk_salary_directions_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_salary_directions_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_salary_directions_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_salary_directions_version_no" ON "salary_statement_directions"("employee_id", "version_no");
CREATE INDEX "ix_salary_directions_direction" ON "salary_statement_directions"("direction_id");
CREATE INDEX "ix_salary_directions_created_by" ON "salary_statement_directions"("created_by_id");

-- ─── Ведомости ───────────────────────────────────────────────────────────────

CREATE TYPE "PayrollStatementStatus" AS ENUM ('DRAFT', 'ON_REVIEW', 'APPROVED', 'CLOSED');
CREATE TYPE "PayrollStatementSection" AS ENUM ('CURRENT', 'INCOMING', 'FUTURE', 'SEPARATE', 'UNDECIDED');
CREATE TYPE "PayrollStatementAction" AS ENUM ('FORMED', 'REFRESHED', 'SUBMITTED', 'RETURNED', 'OUTDATED', 'APPROVED', 'CLOSED');

CREATE TABLE "payroll_statements" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "status" "PayrollStatementStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "payroll_statements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_statements_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_payroll_statements_revision" CHECK ("revision" >= 1),
    CONSTRAINT "ck_payroll_statements_decisions" CHECK (
        ("status" IN ('APPROVED', 'CLOSED')) = ("approved_at" IS NOT NULL)
        AND ("approved_at" IS NULL) = ("approved_by_id" IS NULL)
        AND ("status" = 'CLOSED') = ("closed_at" IS NOT NULL)
        AND ("closed_at" IS NULL) = ("closed_by_id" IS NULL)
    ),
    CONSTRAINT "fk_payroll_statements_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statements_approved_by" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statements_closed_by" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_payroll_statements_month" ON "payroll_statements"("direction_id", "month");
CREATE INDEX "ix_payroll_statements_approved_by" ON "payroll_statements"("approved_by_id");
CREATE INDEX "ix_payroll_statements_closed_by" ON "payroll_statements"("closed_by_id");

-- Утверждённую ведомость можно только закрыть, закрытую нельзя изменить. Утвердить можно только
-- то, что проверяли: порядок статусов держится и мимо приложения.
CREATE FUNCTION protect_payroll_statement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.direction_id<>NEW.direction_id OR OLD.month<>NEW.month OR OLD.status='CLOSED' OR
  (OLD.status='APPROVED' AND (NEW.status<>'CLOSED' OR NEW.revision<>OLD.revision)) OR
  (NEW.status='APPROVED' AND OLD.status<>'ON_REVIEW') OR (NEW.status='CLOSED' AND OLD.status<>'APPROVED') THEN
  RAISE EXCEPTION 'Payroll statement is locked' USING ERRCODE='23514',HINT='trg_payroll_statements_locked';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_payroll_statements_locked BEFORE UPDATE ON "payroll_statements" FOR EACH ROW EXECUTE FUNCTION protect_payroll_statement();

-- Версия и её строки: снимок, после записи не меняется.
CREATE TABLE "payroll_statement_versions" (
    "statement_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "run_id" UUID NOT NULL,
    "content_hash" VARCHAR(64) NOT NULL,
    "totals" JSONB NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pk_payroll_statement_versions" PRIMARY KEY ("statement_id", "revision"),
    CONSTRAINT "ck_payroll_statement_versions_revision" CHECK ("revision" >= 1),
    CONSTRAINT "fk_payroll_statement_versions_statement" FOREIGN KEY ("statement_id") REFERENCES "payroll_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_versions_run" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_versions_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_payroll_statement_versions_run" ON "payroll_statement_versions"("run_id");
CREATE INDEX "ix_payroll_statement_versions_created_by" ON "payroll_statement_versions"("created_by_id");

CREATE TABLE "payroll_statement_lines" (
    "statement_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "line_key" VARCHAR(300) NOT NULL,
    "section" "PayrollStatementSection" NOT NULL,
    "kind" "AccrualKind" NOT NULL,
    "state" "PayrollLineState" NOT NULL,
    "employee_id" UUID NOT NULL,
    "is_partner" BOOLEAN NOT NULL,
    "project_id" UUID,
    "project_period_id" UUID,
    "assignment_id" UUID,
    "payment_term_id" UUID,
    "accrual_id" UUID,
    "salary_direction_id" UUID,
    "work_month" DATE NOT NULL,
    "amount" DECIMAL(14,2),
    "gaps" "AccrualBlocker"[],
    "details" JSONB NOT NULL,
    "line_hash" VARCHAR(64) NOT NULL,
    CONSTRAINT "pk_payroll_statement_lines" PRIMARY KEY ("statement_id", "revision", "line_key"),
    CONSTRAINT "ck_payroll_statement_lines_state" CHECK (
        ("state" = 'CALCULATED') = ("amount" IS NOT NULL)
        AND ("state" = 'NEEDS_CLARIFICATION') = (COALESCE(cardinality("gaps"), 0) > 0)
    ),
    CONSTRAINT "ck_payroll_statement_lines_month" CHECK ("work_month" = date_trunc('month', "work_month")::date),
    -- Остаток бывает только у ставки за период, отдельный учёт — только у строк без проекта
    CONSTRAINT "ck_payroll_statement_lines_section" CHECK (
        ("section" NOT IN ('INCOMING', 'FUTURE') OR "kind" = 'PROJECT_RATE')
        AND ("section" <> 'FUTURE' OR ("state" = 'CALCULATED' AND "accrual_id" IS NULL))
        AND ("section" NOT IN ('SEPARATE', 'UNDECIDED') OR "project_id" IS NULL)
        AND (("section" = 'SEPARATE') = ("salary_direction_id" IS NOT NULL))
    ),
    CONSTRAINT "fk_payroll_statement_lines_version" FOREIGN KEY ("statement_id", "revision") REFERENCES "payroll_statement_versions"("statement_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_lines_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_lines_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_lines_period" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_payroll_statement_lines_assignment" FOREIGN KEY ("assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_lines_term" FOREIGN KEY ("payment_term_id") REFERENCES "payment_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_lines_accrual" FOREIGN KEY ("accrual_id") REFERENCES "accruals"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_lines_salary_direction" FOREIGN KEY ("salary_direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_payroll_statement_lines_employee" ON "payroll_statement_lines"("employee_id");
CREATE INDEX "ix_payroll_statement_lines_project" ON "payroll_statement_lines"("project_id");
CREATE INDEX "ix_payroll_statement_lines_period" ON "payroll_statement_lines"("project_period_id", "project_id");
CREATE INDEX "ix_payroll_statement_lines_assignment" ON "payroll_statement_lines"("assignment_id");
CREATE INDEX "ix_payroll_statement_lines_term" ON "payroll_statement_lines"("payment_term_id");
CREATE INDEX "ix_payroll_statement_lines_accrual" ON "payroll_statement_lines"("accrual_id");
CREATE INDEX "ix_payroll_statement_lines_salary_direction" ON "payroll_statement_lines"("salary_direction_id");

-- История решений: одна запись на переход.
CREATE TABLE "payroll_statement_events" (
    "id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "action" "PayrollStatementAction" NOT NULL,
    "from_status" "PayrollStatementStatus",
    "to_status" "PayrollStatementStatus" NOT NULL,
    "reason" VARCHAR(1000),
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payroll_statement_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_statement_events_reason" CHECK ("action" NOT IN ('RETURNED', 'OUTDATED') OR ("reason" IS NOT NULL AND btrim("reason") <> '')),
    CONSTRAINT "fk_payroll_statement_events_version" FOREIGN KEY ("statement_id", "revision") REFERENCES "payroll_statement_versions"("statement_id", "revision") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_events_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_payroll_statement_events_version" ON "payroll_statement_events"("statement_id", "revision");
CREATE INDEX "ix_payroll_statement_events_actor" ON "payroll_statement_events"("actor_id");

-- ─── Переносы ────────────────────────────────────────────────────────────────

-- Ссылка на часть ставки в следующем месяце. Месяц входит в ключ части, поэтому у части в
-- целевом месяце один перенос, сколько бы раз ни повторяли закрытие.
CREATE TABLE "payroll_carryovers" (
    "id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "line_key" VARCHAR(300) NOT NULL,
    "source_month" DATE NOT NULL,
    "target_month" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "is_amount_fixed" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payroll_carryovers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_carryovers_months" CHECK (
        "source_month" = date_trunc('month', "source_month")::date
        AND "target_month" = date_trunc('month', "target_month")::date
        AND "target_month" > "source_month"
        AND right("line_key", 8) = ':' || to_char("target_month"::timestamp, 'YYYY-MM')
    ),
    CONSTRAINT "ck_payroll_carryovers_amount" CHECK ("amount" >= 0),
    CONSTRAINT "fk_payroll_carryovers_line" FOREIGN KEY ("statement_id", "revision", "line_key") REFERENCES "payroll_statement_lines"("statement_id", "revision", "line_key") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_payroll_carryovers_line_key" ON "payroll_carryovers"("line_key");
CREATE INDEX "ix_payroll_carryovers_line" ON "payroll_carryovers"("statement_id", "revision", "line_key");
CREATE INDEX "ix_payroll_carryovers_target_month" ON "payroll_carryovers"("target_month");

-- Какая поправка закрыла расхождение утверждённой ведомости. Поправка используется один раз.
CREATE TABLE "payroll_statement_corrections" (
    "id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "line_key" VARCHAR(300) NOT NULL,
    "accrual_id" UUID NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payroll_statement_corrections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_statement_corrections_amount" CHECK ("amount" <> 0),
    CONSTRAINT "fk_payroll_statement_corrections_statement" FOREIGN KEY ("statement_id") REFERENCES "payroll_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_corrections_accrual" FOREIGN KEY ("accrual_id") REFERENCES "accruals"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_statement_corrections_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_payroll_statement_corrections_accrual" ON "payroll_statement_corrections"("accrual_id");
CREATE INDEX "ix_payroll_statement_corrections_line" ON "payroll_statement_corrections"("statement_id", "line_key");
CREATE INDEX "ix_payroll_statement_corrections_created_by" ON "payroll_statement_corrections"("created_by_id");

-- ─── Реестр начислений ───────────────────────────────────────────────────────

-- Ведомость, которая утвердила строку. Колонка одна, поэтому вторая ведомость ту же сумму не возьмёт.
ALTER TABLE accruals ADD COLUMN statement_id UUID;
ALTER TABLE accruals
  ADD CONSTRAINT fk_accruals_statement FOREIGN KEY (statement_id) REFERENCES payroll_statements(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT ck_accruals_statement CHECK (statement_id IS NULL OR status = 'APPROVED'),
  DROP CONSTRAINT ck_accruals_adjustment,
  -- Без исходной строки поправка — общая на сотрудника или к проекту, если начисление за
  -- утверждённый месяц в реестр не попало. Условий и приёмки у неё нет.
  ADD CONSTRAINT ck_accruals_adjustment CHECK (
    (kind = 'ADJUSTMENT' AND amount IS NOT NULL AND amount <> 0 AND comment IS NOT NULL AND btrim(comment) <> ''
      AND (adjusts_accrual_id IS NOT NULL
        OR (payment_term_id IS NULL AND task_acceptance_id IS NULL
          AND (project_id IS NOT NULL OR (project_period_id IS NULL AND assignment_id IS NULL)))))
    OR (kind <> 'ADJUSTMENT' AND adjusts_accrual_id IS NULL AND (amount IS NULL OR amount >= 0))
  );
CREATE INDEX ix_accruals_statement ON accruals (statement_id);

CREATE OR REPLACE FUNCTION protect_accrual() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source accruals; acceptance task_acceptances; parent_project uuid; term payment_terms; period_status "AccrualPeriodStatus"; total numeric;
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Accrual deletion is forbidden' USING ERRCODE='23514',HINT='trg_accruals_locked';
 END IF;
 SELECT status INTO period_status FROM accrual_periods WHERE month=NEW.accrual_month FOR SHARE;
 -- Месяца нет — строку отклонит fk_accruals_period_month.
 IF period_status <> 'OPEN' THEN
  RAISE EXCEPTION 'Accrual period is not open' USING ERRCODE='23514',HINT='trg_accruals_period_locked';
 END IF;
 -- Ведомость Production утверждена: строки проекта за её месяц больше не меняются (ADR-37 п. 5).
 IF NEW.project_id IS NOT NULL AND EXISTS (
  SELECT 1 FROM payroll_statements s JOIN projects p ON p.direction_id=s.direction_id
  WHERE p.id=NEW.project_id AND s.month=NEW.accrual_month AND s.status IN ('APPROVED','CLOSED')
 ) THEN
  RAISE EXCEPTION 'Payroll statement is locked' USING ERRCODE='23514',HINT='trg_accruals_statement_locked';
 END IF;
 -- Строку утвердили раньше ведомости: меняется только ссылка на ведомость, и только один раз.
 IF TG_OP='UPDATE' AND OLD.status='APPROVED' AND OLD.statement_id IS NULL AND NEW.statement_id IS NOT NULL AND
  to_jsonb(OLD) - '{statement_id,version,updated_at}'::text[] = to_jsonb(NEW) - '{statement_id,version,updated_at}'::text[] THEN
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (OLD.idempotency_key,OLD.employee_id,OLD.kind,OLD.accrual_month,OLD.adjusts_accrual_id,OLD.segment_from,OLD.unit_no,OLD.created_by_id,OLD.created_at) IS DISTINCT FROM
     (NEW.idempotency_key,NEW.employee_id,NEW.kind,NEW.accrual_month,NEW.adjusts_accrual_id,NEW.segment_from,NEW.unit_no,NEW.created_by_id,NEW.created_at) OR
   OLD.status='APPROVED' OR (OLD.status='NEEDS_REVIEW' AND NEW.status='APPROVED') THEN
   RAISE EXCEPTION 'Accrual is immutable' USING ERRCODE='23514',HINT='trg_accruals_locked';
  END IF;
 END IF;
 IF NEW.payment_term_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.payment_term_id IS DISTINCT FROM OLD.payment_term_id) THEN
  SELECT * INTO term FROM payment_terms WHERE id=NEW.payment_term_id FOR SHARE;
  IF term.id IS NULL OR term.employee_id<>NEW.employee_id OR term.currency<>NEW.currency OR
   (NEW.kind='SALARY' AND term.scheme NOT IN ('FIXED','FIXED_PLUS_PER_PROJECT')) OR
   (NEW.kind='PROJECT_RATE' AND term.scheme NOT IN ('PER_PROJECT','FIXED_PLUS_PER_PROJECT','MANUAL')) OR
   (NEW.kind='PER_UNIT' AND term.scheme<>'PER_UNIT') OR
   (NEW.kind='COMMISSION' AND term.scheme<>'COMMISSION') THEN
   RAISE EXCEPTION 'Payment terms do not match' USING ERRCODE='23514',HINT='ck_accruals_term_source';
  END IF;
  NEW.payment_term_snapshot:=jsonb_build_object('scheme',term.scheme,'fixedAmount',term.fixed_amount::text,'perProjectAmount',term.per_project_amount::text,'unitRate',term.unit_rate::text,'workUnitId',term.work_unit_id,'tierBasis',term.tier_basis,'rateBasis',term.rate_basis,'commissionPercent',term.commission_percent::text,'plannedProjectsPerPerson',term.planned_projects_per_person,'currency',term.currency);
 END IF;
 IF TG_OP='UPDATE' AND NEW.payment_term_id IS NOT DISTINCT FROM OLD.payment_term_id THEN
  NEW.payment_term_snapshot:=OLD.payment_term_snapshot;
 END IF;
 IF NEW.payment_term_id IS NULL THEN NEW.payment_term_snapshot:=NULL; END IF;
 IF NEW.task_acceptance_id IS NOT NULL THEN
  SELECT * INTO acceptance FROM task_acceptances WHERE id=NEW.task_acceptance_id;
  SELECT project_id INTO parent_project FROM tasks WHERE id=acceptance.task_id;
  -- Строка «Требует уточнения» хранит несовпадающие условия: так виден блокер UNIT_MISMATCH.
  IF (NEW.kind='PER_UNIT' AND NEW.status<>'NEEDS_REVIEW' AND NEW.payment_term_id IS NOT NULL AND (NEW.payment_term_snapshot->>'workUnitId') IS DISTINCT FROM acceptance.work_unit_id::text) OR acceptance.id IS NULL OR (NEW.kind='PER_UNIT' AND (acceptance.work_unit_id IS NULL OR acceptance.accepted_volume<=0)) OR acceptance.employee_id<>NEW.employee_id OR parent_project IS DISTINCT FROM NEW.project_id OR
     acceptance.project_period_id IS DISTINCT FROM NEW.project_period_id THEN
   RAISE EXCEPTION 'Accrual acceptance does not match' USING ERRCODE='23514',HINT='ck_accruals_acceptance_source';
  END IF;
 END IF;
 -- Поправка: к утверждённой строке — в любом открытом месяце, к черновику — в том же месяце.
 -- Поправку без исходной строки проверяет ck_accruals_adjustment.
 IF NEW.kind='ADJUSTMENT' AND NEW.adjusts_accrual_id IS NOT NULL AND TG_OP='INSERT' THEN
  SELECT * INTO source FROM accruals WHERE id=NEW.adjusts_accrual_id FOR UPDATE;
  IF source.id IS NULL OR source.kind='ADJUSTMENT' OR
   NOT (source.status='APPROVED' OR (source.status='DRAFT' AND source.accrual_month=NEW.accrual_month)) OR
   (NEW.employee_id,NEW.project_id,NEW.project_period_id,NEW.reporting_period_id,NEW.payment_term_id,NEW.task_acceptance_id,NEW.assignment_id,NEW.currency,NEW.fx_rate,NEW.fx_rate_date)
   IS DISTINCT FROM (source.employee_id,source.project_id,source.project_period_id,source.reporting_period_id,source.payment_term_id,source.task_acceptance_id,source.assignment_id,source.currency,source.fx_rate,source.fx_rate_date) THEN
   RAISE EXCEPTION 'Adjustment must match the original accrual' USING ERRCODE='23514',HINT='ck_accruals_adjustment_source';
  END IF;
  -- Сумма черновика ещё пересчитается, отрицательный итог открытого месяца виден в расчёте
  IF source.status='APPROVED' THEN
   SELECT source.amount + COALESCE(sum(amount),0) + NEW.amount INTO total
   FROM accruals WHERE adjusts_accrual_id=source.id AND status<>'CANCELLED';
   IF total<0 THEN
    RAISE EXCEPTION 'Adjusted accrual total is negative' USING ERRCODE='23514',HINT='ck_accruals_adjustment_source';
   END IF;
  END IF;
  NEW.payment_term_snapshot:=source.payment_term_snapshot;
 END IF;
 RETURN NEW;
END $$;

-- ─── Права по умолчанию: на проверку ведомость отправляет тот, кто её готовит ─
INSERT INTO role_grants (role_id, resource, level, scope)
SELECT id, 'payroll_statement_submit', 'ALLOWED', 'ALL'::"AccessScope"
FROM roles
WHERE code = 'FINANCIER' AND NOT is_system
ON CONFLICT (role_id, resource, scope) DO NOTHING;

RESET statement_timeout;
RESET lock_timeout;
