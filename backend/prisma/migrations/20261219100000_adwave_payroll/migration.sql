SET lock_timeout = '5s';
SET statement_timeout = '60s';
-- Индексы и внешние ключи ставятся на таблицы, созданные этой миграцией или миграцией 2.1,
-- которая ещё нигде не развёрнута: таблицы пусты, рабочие данные не блокируются.
-- SMALLINT — баллы качества 0–3 и номер периода клиента: предел типа с запасом.
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, prefer-bigint-over-smallint

-- ТЗ 2.2 AdWave: оценки качества, поправки и штрафы, входящие остатки прежнего реестра,
-- подтверждённый номер периода клиента и запуски предварительного расчёта зарплаты.
-- Действующие начисления, подтверждённые и закрытые месяцы не меняет.

CREATE TYPE "AdwavePayrollRunStatus" AS ENUM ('DRAFT', 'NEEDS_CLARIFICATION', 'SUPERSEDED');
CREATE TYPE "AdwavePayAdjustmentKind" AS ENUM ('ADJUSTMENT', 'PENALTY');

-- Номер периода клиента, подтверждённый вручную: история до CRM, параллельные проекты.
-- Без него номер вычисляется по цепочке периодов клиента.
ALTER TABLE "adwave_period_facts" ADD COLUMN "client_period_no" SMALLINT,
    ADD CONSTRAINT "ck_adwave_period_client_no" CHECK ("client_period_no" IS NULL OR "client_period_no" > 0);

-- ─── Оценка качества ─────────────────────────────────────────────────────────────
-- Ключ — период, сотрудник и роль: разделение назначения на отрезки оценку не дублирует.
-- Балл NULL — не заполнен; решение NULL — нет ответа, false — явный запрет бонуса.
CREATE TABLE "adwave_quality_evaluations" (
    "id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "initiative" SMALLINT,
    "launches" SMALLINT,
    "creatives" SMALLINT,
    "communication" SMALLINT,
    "metrics" SMALLINT,
    "bonus_decision" BOOLEAN,
    "comment" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_quality_evaluations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_quality_scores" CHECK (
        ("initiative" IS NULL OR "initiative" BETWEEN 0 AND 3)
        AND ("launches" IS NULL OR "launches" BETWEEN 0 AND 3)
        AND ("creatives" IS NULL OR "creatives" BETWEEN 0 AND 3)
        AND ("communication" IS NULL OR "communication" BETWEEN 0 AND 3)
        AND ("metrics" IS NULL OR "metrics" BETWEEN 0 AND 3)
    )
);
CREATE UNIQUE INDEX "uq_adwave_quality_key" ON "adwave_quality_evaluations"("period_id", "employee_id", "project_role_id");
CREATE INDEX "ix_adwave_quality_project" ON "adwave_quality_evaluations"("period_id", "project_id");
CREATE INDEX "ix_adwave_quality_employee" ON "adwave_quality_evaluations"("employee_id");
CREATE INDEX "ix_adwave_quality_role" ON "adwave_quality_evaluations"("project_role_id");
CREATE INDEX "ix_adwave_quality_created_by" ON "adwave_quality_evaluations"("created_by_id");
CREATE INDEX "ix_adwave_quality_updated_by" ON "adwave_quality_evaluations"("updated_by_id");
ALTER TABLE "adwave_quality_evaluations"
    ADD CONSTRAINT "fk_adwave_quality_period_project" FOREIGN KEY ("period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    ADD CONSTRAINT "fk_adwave_quality_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_quality_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_quality_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_quality_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Поправки и штрафы ──────────────────────────────────────────────────────────
-- Запись не меняется и не удаляется: отмена — встречной поправкой. Штраф — положительная
-- сумма, вычитается один раз. Перенос между сотрудниками — две записи с общим transfer_id.
CREATE TABLE "adwave_pay_adjustments" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_id" UUID,
    "project_role_id" UUID,
    "target_month" DATE NOT NULL,
    "kind" "AdwavePayAdjustmentKind" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "transfer_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_pay_adjustments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_adjustments_month" CHECK ("target_month" = date_trunc('month', "target_month")::date),
    CONSTRAINT "ck_adwave_adjustments_amount" CHECK (
        ("kind" = 'PENALTY' AND "amount" > 0) OR ("kind" = 'ADJUSTMENT' AND "amount" <> 0)
    ),
    CONSTRAINT "ck_adwave_adjustments_reason" CHECK (btrim("reason") <> '')
);
CREATE INDEX "ix_adwave_adjustments_month" ON "adwave_pay_adjustments"("direction_id", "target_month");
CREATE INDEX "ix_adwave_adjustments_employee" ON "adwave_pay_adjustments"("employee_id", "target_month");
CREATE INDEX "ix_adwave_adjustments_project" ON "adwave_pay_adjustments"("project_id");
CREATE INDEX "ix_adwave_adjustments_role" ON "adwave_pay_adjustments"("project_role_id");
CREATE INDEX "ix_adwave_adjustments_transfer" ON "adwave_pay_adjustments"("transfer_id");
CREATE INDEX "ix_adwave_adjustments_created_by" ON "adwave_pay_adjustments"("created_by_id");
ALTER TABLE "adwave_pay_adjustments"
    ADD CONSTRAINT "fk_adwave_adjustments_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_adjustments_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_adjustments_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_adjustments_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_adjustments_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Входящий остаток прежнего реестра ──────────────────────────────────────────
-- Остаток на месяц из Excel: подтверждённый ноль допустим, неизвестный — пропуск в расчёте.
CREATE TABLE "adwave_opening_balances" (
    "direction_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "source" VARCHAR(500) NOT NULL,
    "comment" VARCHAR(1000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_opening_balances_pkey" PRIMARY KEY ("direction_id", "employee_id", "month"),
    CONSTRAINT "ck_adwave_opening_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_adwave_opening_source" CHECK (btrim("source") <> '')
);
CREATE INDEX "ix_adwave_opening_employee" ON "adwave_opening_balances"("employee_id");
CREATE INDEX "ix_adwave_opening_updated_by" ON "adwave_opening_balances"("updated_by_id");
ALTER TABLE "adwave_opening_balances"
    ADD CONSTRAINT "fk_adwave_opening_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_opening_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_opening_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Запуски расчёта ────────────────────────────────────────────────────────────
-- Действующий черновик месяца — один на направление; пересчёт заменяет его целиком в одной
-- транзакции, прежний остаётся как SUPERSEDED. Повтор с тем же ключом не создаёт запуск.
CREATE TABLE "adwave_payroll_runs" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "calculated_on" DATE NOT NULL,
    "rules" JSONB NOT NULL,
    "rules_version" VARCHAR(50) NOT NULL,
    "input_hash" VARCHAR(64) NOT NULL,
    "status" "AdwavePayrollRunStatus" NOT NULL,
    "stale_at" TIMESTAMPTZ(3),
    "superseded_by_id" UUID,
    "totals" JSONB NOT NULL,
    "employee_count" INTEGER NOT NULL,
    "issue_count" INTEGER NOT NULL,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "actor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "adwave_payroll_runs_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_runs_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_adwave_runs_superseded" CHECK (("status" = 'SUPERSEDED') = ("superseded_by_id" IS NOT NULL)),
    CONSTRAINT "ck_adwave_runs_counts" CHECK ("employee_count" >= 0 AND "issue_count" >= 0)
);
CREATE UNIQUE INDEX "uq_adwave_runs_idempotency" ON "adwave_payroll_runs"("actor_id", "idempotency_key");
CREATE UNIQUE INDEX "uq_adwave_runs_active_month" ON "adwave_payroll_runs"("direction_id", "month") WHERE "status" <> 'SUPERSEDED';
CREATE INDEX "ix_adwave_runs_month" ON "adwave_payroll_runs"("direction_id", "month", "created_at");
CREATE INDEX "ix_adwave_runs_superseded_by" ON "adwave_payroll_runs"("superseded_by_id");
ALTER TABLE "adwave_payroll_runs"
    ADD CONSTRAINT "fk_adwave_runs_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- Отложенная проверка: пересчёт сначала закрывает прежний черновик ссылкой на новый,
    -- затем вставляет новый — в одной транзакции, без окна с двумя действующими черновиками
    ADD CONSTRAINT "fk_adwave_runs_superseded_by" FOREIGN KEY ("superseded_by_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED,
    ADD CONSTRAINT "fk_adwave_runs_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Свод сотрудника: оклад и общие поправки учитываются один раз (ключ — запуск и сотрудник).
-- Суммы — точные, без округления; до тенге округляется только отображение итога.
CREATE TABLE "adwave_payroll_employees" (
    "run_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "new_parts" DECIMAL(24,10) NOT NULL,
    "incoming" DECIMAL(24,10) NOT NULL,
    "opening_balance" DECIMAL(14,2),
    "salary" DECIMAL(14,2) NOT NULL,
    "penalties" DECIMAL(14,2) NOT NULL,
    "adjustments" DECIMAL(14,2) NOT NULL,
    "month_total" DECIMAL(24,10) NOT NULL,
    "preliminary" DECIMAL(24,10) NOT NULL,
    "complete" BOOLEAN NOT NULL,
    "salary_detail" JSONB,
    "future" JSONB NOT NULL,
    "issues" JSONB NOT NULL,
    "adjustment_ids" UUID[] NOT NULL,
    CONSTRAINT "adwave_payroll_employees_pkey" PRIMARY KEY ("run_id", "employee_id")
);
CREATE INDEX "ix_adwave_payroll_employees_employee" ON "adwave_payroll_employees"("employee_id");
ALTER TABLE "adwave_payroll_employees"
    ADD CONSTRAINT "fk_adwave_payroll_employees_run" FOREIGN KEY ("run_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_payroll_employees_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Начисление назначения за полный период: компоненты с условием, исходным значением,
-- коэффициентом и результатом; входные данные — снимок ставки, оценки и данных периода.
CREATE TABLE "adwave_payroll_items" (
    "run_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "full_amount" DECIMAL(24,10) NOT NULL,
    "complete" BOOLEAN NOT NULL,
    "zero_reason" VARCHAR(40),
    "components" JSONB NOT NULL,
    "issues" JSONB NOT NULL,
    "inputs" JSONB NOT NULL,
    CONSTRAINT "adwave_payroll_items_pkey" PRIMARY KEY ("run_id", "period_id", "assignment_id")
);
CREATE INDEX "ix_adwave_payroll_items_employee" ON "adwave_payroll_items"("run_id", "employee_id");
CREATE INDEX "ix_adwave_payroll_items_period" ON "adwave_payroll_items"("period_id", "project_id");
CREATE INDEX "ix_adwave_payroll_items_assignment" ON "adwave_payroll_items"("assignment_id");
CREATE INDEX "ix_adwave_payroll_items_project" ON "adwave_payroll_items"("project_id");
CREATE INDEX "ix_adwave_payroll_items_role" ON "adwave_payroll_items"("project_role_id");
CREATE INDEX "ix_adwave_payroll_items_employee_id" ON "adwave_payroll_items"("employee_id");
ALTER TABLE "adwave_payroll_items"
    ADD CONSTRAINT "fk_adwave_payroll_items_run" FOREIGN KEY ("run_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_payroll_items_period" FOREIGN KEY ("period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    ADD CONSTRAINT "fk_adwave_payroll_items_assignment" FOREIGN KEY ("assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_payroll_items_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_payroll_items_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Часть начисления: участие назначения в одном календарном месяце. Одна часть периода
-- попадает в черновик один раз; month — месяц, за который полагается сумма.
CREATE TABLE "adwave_payroll_parts" (
    "run_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "employee_id" UUID NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "period_days" INTEGER NOT NULL,
    "share_percent" DECIMAL(7,4) NOT NULL,
    "amount" DECIMAL(24,10) NOT NULL,
    CONSTRAINT "adwave_payroll_parts_pkey" PRIMARY KEY ("run_id", "period_id", "assignment_id", "month"),
    CONSTRAINT "ck_adwave_parts_days" CHECK (
        "days" > 0 AND "period_days" >= "days" AND "to_day" >= "from_day"
        AND "month" = date_trunc('month', "from_day")::date
        AND date_trunc('month', "to_day")::date = "month"
    )
);
CREATE INDEX "ix_adwave_payroll_parts_employee" ON "adwave_payroll_parts"("run_id", "employee_id");
CREATE INDEX "ix_adwave_payroll_parts_employee_id" ON "adwave_payroll_parts"("employee_id");
ALTER TABLE "adwave_payroll_parts"
    ADD CONSTRAINT "fk_adwave_payroll_parts_item" FOREIGN KEY ("run_id", "period_id", "assignment_id") REFERENCES "adwave_payroll_items"("run_id", "period_id", "assignment_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_payroll_parts_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Права по умолчанию: оценку качества ведёт ответственный за проект ─────────────
INSERT INTO role_grants (role_id, resource, level, scope)
SELECT id, 'project_quality', 'WRITE', 'RESPONSIBLE'::"AccessScope"
FROM roles
WHERE code IN ('TEAM_LEAD', 'OPERATIONS_MARKETER') AND NOT is_system
ON CONFLICT (role_id, resource, scope) DO NOTHING;
