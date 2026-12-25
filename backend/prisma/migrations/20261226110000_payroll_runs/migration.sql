-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, ban-drop-constraint, require-concurrent-index-deletion
-- Новые таблицы пусты, в accruals до запуска нет реальных данных (§8 плана ТЗ №1): индексы и
-- ограничения создаются мгновенно.
-- Запуски расчёта Production и ключи строк реестра (ADR-36).
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ─── Реестр начислений: ключ основания ───────────────────────────────────────

-- Предохранитель: утверждённая строка за всю приёмку роликов не меняется, а новый расчёт
-- посчитал бы те же ролики второй раз. Такие строки разбирает человек.
DO $$
BEGIN
 IF EXISTS (
  SELECT 1 FROM accruals
  WHERE kind = 'PER_UNIT' AND status = 'APPROVED' AND breakdown->>'tierBasis' = 'ITEM_DURATION'
 ) THEN
  RAISE EXCEPTION 'accruals: approved per-item lines exist, split them by unit first';
 END IF;
END $$;

ALTER TABLE accruals ADD COLUMN segment_from DATE, ADD COLUMN unit_no INTEGER;

-- Ставка за проект теперь различает договорный период и отрезок условий. Прежние строки, в том
-- числе утверждённые, получают новый ключ: иначе расчёт создал бы рядом вторую такую же.
ALTER TABLE accruals DISABLE TRIGGER trg_accruals_locked;
UPDATE accruals a
SET segment_from = part.segment_from,
    idempotency_key = concat_ws(':', 'project', a.assignment_id, a.project_period_id, part.segment_from, to_char(a.accrual_month, 'YYYY-MM'))
FROM (
  SELECT line.id, GREATEST(pa.valid_from, COALESCE(max(t.valid_from), pa.valid_from)) AS segment_from
  FROM accruals line
  JOIN project_assignments pa ON pa.id = line.assignment_id
  LEFT JOIN project_assignment_terms t
    ON t.assignment_id = pa.id AND t.valid_from < line.accrual_month + INTERVAL '1 month'
  WHERE line.kind = 'PROJECT_RATE'
  GROUP BY line.id, pa.valid_from
) part
WHERE part.id = a.id;
ALTER TABLE accruals ENABLE TRIGGER trg_accruals_locked;

-- Ролики считаются по одному: неутверждённые общие строки заменит следующий расчёт.
UPDATE accruals SET status = 'CANCELLED', version = version + 1, updated_at = now()
WHERE kind = 'PER_UNIT' AND status IN ('DRAFT', 'NEEDS_REVIEW') AND breakdown->>'tierBasis' = 'ITEM_DURATION';

DROP INDEX uq_accruals_accepted_unit;
DROP INDEX uq_accruals_assignment_month;
-- NULLS NOT DISTINCT: строка за всю приёмку (без номера ролика) тоже одна.
CREATE UNIQUE INDEX uq_accruals_accepted_unit ON accruals (task_acceptance_id, unit_no) NULLS NOT DISTINCT WHERE kind = 'PER_UNIT' AND status <> 'CANCELLED';
CREATE UNIQUE INDEX uq_accruals_project_part ON accruals (assignment_id, project_period_id, segment_from, accrual_month) WHERE kind = 'PROJECT_RATE' AND status <> 'CANCELLED';
CREATE UNIQUE INDEX uq_accruals_commission ON accruals (project_period_id, employee_id) WHERE kind = 'COMMISSION' AND status <> 'CANCELLED';

ALTER TABLE accruals
  DROP CONSTRAINT ck_accruals_project_rate,
  DROP CONSTRAINT ck_accruals_adjustment,
  ADD CONSTRAINT ck_accruals_project_rate CHECK (
    (kind = 'PROJECT_RATE') = (segment_from IS NOT NULL)
    AND (kind <> 'PROJECT_RATE' OR (project_id IS NOT NULL AND project_period_id IS NOT NULL AND assignment_id IS NOT NULL))
  ),
  ADD CONSTRAINT ck_accruals_unit_no CHECK (unit_no IS NULL OR (unit_no >= 1 AND kind = 'PER_UNIT')),
  ADD CONSTRAINT ck_accruals_commission CHECK (kind <> 'COMMISSION' OR (project_id IS NOT NULL AND project_period_id IS NOT NULL AND assignment_id IS NULL AND task_acceptance_id IS NULL)),
  -- Общая поправка относится к сотруднику и месяцу: проекта и условий у неё нет.
  ADD CONSTRAINT ck_accruals_adjustment CHECK (
    (kind = 'ADJUSTMENT' AND amount IS NOT NULL AND amount <> 0 AND comment IS NOT NULL AND btrim(comment) <> ''
      AND (adjusts_accrual_id IS NOT NULL OR (project_id IS NULL AND project_period_id IS NULL AND assignment_id IS NULL AND payment_term_id IS NULL AND task_acceptance_id IS NULL)))
    OR (kind <> 'ADJUSTMENT' AND adjusts_accrual_id IS NULL AND (amount IS NULL OR amount >= 0))
  );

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
 -- Общую поправку без исходной строки проверяет ck_accruals_adjustment.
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

-- ─── Запуски расчёта ─────────────────────────────────────────────────────────

CREATE TYPE "PayrollRunStatus" AS ENUM ('ACTIVE', 'SUPERSEDED');
CREATE TYPE "PayrollRunTrigger" AS ENUM ('MANUAL', 'AUTO');
CREATE TYPE "PayrollLineState" AS ENUM ('CALCULATED', 'NEEDS_CLARIFICATION', 'AWAITING_EVENT', 'NOT_APPLICABLE');
CREATE TYPE "PayrollChangeSource" AS ENUM ('PROJECT', 'ASSIGNMENT', 'PAY_PERCENT', 'PAYMENT_TERM', 'ACCEPTANCE', 'WORK_CALENDAR', 'PAYROLL_RULES', 'COMMISSION', 'SALARY_AMOUNT', 'ADJUSTMENT');

-- Версия расчёта месяца. Прежние версии остаются историей, действующая у месяца одна.
CREATE TABLE "payroll_runs" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "version_no" INTEGER NOT NULL,
    "status" "PayrollRunStatus" NOT NULL DEFAULT 'ACTIVE',
    "trigger" "PayrollRunTrigger" NOT NULL,
    "rules_version_id" UUID,
    "formula_version" VARCHAR(50) NOT NULL,
    "result_hash" VARCHAR(64) NOT NULL,
    "recipient_count" INTEGER NOT NULL,
    "issue_count" INTEGER NOT NULL,
    "awaiting_count" INTEGER NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "refreshed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "superseded_at" TIMESTAMPTZ(3),
    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_runs_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_payroll_runs_version" CHECK ("version_no" >= 1),
    CONSTRAINT "ck_payroll_runs_counts" CHECK ("recipient_count" >= 0 AND "issue_count" >= 0 AND "awaiting_count" >= 0),
    CONSTRAINT "ck_payroll_runs_superseded" CHECK (("status" = 'SUPERSEDED') = ("superseded_at" IS NOT NULL)),
    CONSTRAINT "fk_payroll_runs_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_runs_rules" FOREIGN KEY ("rules_version_id") REFERENCES "payroll_rule_sets"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_runs_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_payroll_runs_rules" ON "payroll_runs"("rules_version_id");
CREATE INDEX "ix_payroll_runs_actor" ON "payroll_runs"("actor_id");
CREATE UNIQUE INDEX "uq_payroll_runs_version_no" ON "payroll_runs"("direction_id", "month", "version_no");
CREATE UNIQUE INDEX "uq_payroll_runs_active" ON "payroll_runs"("direction_id", "month") WHERE "status" = 'ACTIVE';

-- Снимок строк версии. Ключ основания одинаков во всех версиях: по нему видно прежнее значение.
CREATE TABLE "payroll_run_lines" (
    "run_id" UUID NOT NULL,
    "line_key" VARCHAR(300) NOT NULL,
    "kind" "AccrualKind" NOT NULL,
    "state" "PayrollLineState" NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_id" UUID,
    "project_period_id" UUID,
    "assignment_id" UUID,
    "payment_term_id" UUID,
    "accrual_id" UUID,
    "amount" DECIMAL(14,2),
    "is_protected" BOOLEAN NOT NULL DEFAULT false,
    "diverges" BOOLEAN NOT NULL DEFAULT false,
    "calculated_amount" DECIMAL(14,2),
    "gaps" "AccrualBlocker"[],
    "details" JSONB NOT NULL,
    "line_hash" VARCHAR(64) NOT NULL,
    CONSTRAINT "pk_payroll_run_lines" PRIMARY KEY ("run_id","line_key"),
    -- Сумма есть только у рассчитанной строки, причина — только у той, что требует уточнения
    CONSTRAINT "ck_payroll_run_lines_state" CHECK (
        ("state" = 'CALCULATED') = ("amount" IS NOT NULL)
        AND ("state" = 'NEEDS_CLARIFICATION') = (COALESCE(cardinality("gaps"), 0) > 0)
        AND ("state" = 'CALCULATED' OR NOT "is_protected")
    ),
    CONSTRAINT "ck_payroll_run_lines_divergence" CHECK (
        ("is_protected" OR NOT "diverges") AND ("diverges" OR "calculated_amount" IS NULL)
    ),
    CONSTRAINT "fk_payroll_run_lines_run" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_run_lines_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_run_lines_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_run_lines_period" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_payroll_run_lines_assignment" FOREIGN KEY ("assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_run_lines_term" FOREIGN KEY ("payment_term_id") REFERENCES "payment_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_run_lines_accrual" FOREIGN KEY ("accrual_id") REFERENCES "accruals"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_payroll_run_lines_employee" ON "payroll_run_lines"("employee_id");
CREATE INDEX "ix_payroll_run_lines_project" ON "payroll_run_lines"("project_id");
CREATE INDEX "ix_payroll_run_lines_period" ON "payroll_run_lines"("project_period_id", "project_id");
CREATE INDEX "ix_payroll_run_lines_assignment" ON "payroll_run_lines"("assignment_id");
CREATE INDEX "ix_payroll_run_lines_term" ON "payroll_run_lines"("payment_term_id");
CREATE INDEX "ix_payroll_run_lines_accrual" ON "payroll_run_lines"("accrual_id");

-- Очередь изменений источников: правка только добавляет запись и не ждёт расчёт.
CREATE TABLE "payroll_changes" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "source" "PayrollChangeSource" NOT NULL,
    "source_id" VARCHAR(100) NOT NULL,
    "project_id" UUID,
    "employee_id" UUID,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "handled_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error_code" VARCHAR(100),
    CONSTRAINT "payroll_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_changes_attempts" CHECK ("attempts" >= 0 AND ("error_code" IS NULL OR "handled_at" IS NULL)),
    CONSTRAINT "fk_payroll_changes_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_changes_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_changes_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_changes_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_payroll_changes_direction" ON "payroll_changes"("direction_id", "handled_at");
CREATE INDEX "ix_payroll_changes_project" ON "payroll_changes"("project_id");
CREATE INDEX "ix_payroll_changes_employee" ON "payroll_changes"("employee_id");
CREATE INDEX "ix_payroll_changes_actor" ON "payroll_changes"("actor_id");

-- Факты для комиссии: оплата клиента и подтверждённая сумма. Версии только добавляются.
CREATE TABLE "commission_confirmations" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "project_period_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "client_paid_on" DATE,
    "base_amount" DECIMAL(14,2),
    "reason" VARCHAR(1000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "commission_confirmations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_commission_confirmations_version" CHECK ("version_no" >= 1),
    CONSTRAINT "ck_commission_confirmations_base" CHECK ("base_amount" IS NULL OR "base_amount" >= 0),
    CONSTRAINT "ck_commission_confirmations_reason" CHECK (btrim("reason") <> ''),
    CONSTRAINT "fk_commission_confirmations_period" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_commission_confirmations_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_commission_confirmations_period" ON "commission_confirmations"("project_period_id", "project_id");
CREATE INDEX "ix_commission_confirmations_created_by" ON "commission_confirmations"("created_by_id");
CREATE UNIQUE INDEX "uq_commission_confirmations_version_no" ON "commission_confirmations"("project_period_id", "version_no");

-- Оклад за неполный месяц, когда его сумму вносит финансист. Версии только добавляются.
CREATE TABLE "salary_month_amounts" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "version_no" INTEGER NOT NULL,
    "amount" DECIMAL(14,2),
    "reason" VARCHAR(1000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "salary_month_amounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_salary_month_amounts_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_salary_month_amounts_version" CHECK ("version_no" >= 1),
    CONSTRAINT "ck_salary_month_amounts_amount" CHECK ("amount" IS NULL OR "amount" >= 0),
    CONSTRAINT "ck_salary_month_amounts_reason" CHECK (btrim("reason") <> ''),
    CONSTRAINT "fk_salary_month_amounts_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_salary_month_amounts_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_salary_month_amounts_created_by" ON "salary_month_amounts"("created_by_id");
CREATE UNIQUE INDEX "uq_salary_month_amounts_version_no" ON "salary_month_amounts"("employee_id", "month", "version_no");

RESET statement_timeout;
RESET lock_timeout;
