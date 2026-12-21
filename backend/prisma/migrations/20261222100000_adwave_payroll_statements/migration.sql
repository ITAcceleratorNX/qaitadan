SET lock_timeout = '5s';
SET statement_timeout = '60s';
-- Все индексы и внешние ключи ставятся на таблицы, созданные этой миграцией (они пусты),
-- кроме adwave_pay_adjustments.source_statement_id: колонка новая и пустая, таблица
-- поправок AdWave ещё нигде не развёрнута.
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid

-- ТЗ 2.3–2.4 AdWave: ведомость месяца со статусами и версиями, закрытие и перенос остатков.
-- Начисления и расчёт 2.2 не меняются: ведомость хранит снимок выбранного запуска.

CREATE TYPE "AdwaveStatementStatus" AS ENUM ('DRAFT', 'ON_REVIEW', 'APPROVED', 'CLOSED');

-- Одна действующая ведомость на направление и месяц; версии — последовательные номера
CREATE TABLE "adwave_payroll_statements" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "status" "AdwaveStatementStatus" NOT NULL DEFAULT 'DRAFT',
    -- Номер действующей версии содержимого (v01, v02 …)
    "revision" INTEGER NOT NULL,
    "run_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "closed_by_id" UUID,
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "adwave_payroll_statements_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_statements_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_adwave_statements_revision" CHECK ("revision" >= 1),
    CONSTRAINT "ck_adwave_statements_approved" CHECK (
        ("status" IN ('APPROVED', 'CLOSED')) = ("approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL)),
    CONSTRAINT "ck_adwave_statements_closed" CHECK (
        ("status" = 'CLOSED') = ("closed_by_id" IS NOT NULL AND "closed_at" IS NOT NULL))
);
CREATE UNIQUE INDEX "uq_adwave_statements_month" ON "adwave_payroll_statements"("direction_id", "month");
CREATE INDEX "ix_adwave_statements_run" ON "adwave_payroll_statements"("run_id");
CREATE INDEX "ix_adwave_statements_approved_by" ON "adwave_payroll_statements"("approved_by_id");
CREATE INDEX "ix_adwave_statements_closed_by" ON "adwave_payroll_statements"("closed_by_id");
ALTER TABLE "adwave_payroll_statements"
    ADD CONSTRAINT "fk_adwave_statements_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_statements_run" FOREIGN KEY ("run_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_statements_approved_by" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_statements_closed_by" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Версия ведомости: неизменяемый снимок строк, имён, источников и итогов запуска 2.2.
-- Справочники меняются — выгрузка версии остаётся прежней.
CREATE TABLE "adwave_payroll_statement_versions" (
    "statement_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "run_id" UUID NOT NULL,
    "content" JSONB NOT NULL,
    "totals" JSONB NOT NULL,
    "employee_count" INTEGER NOT NULL,
    "issue_count" INTEGER NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_payroll_statement_versions_pkey" PRIMARY KEY ("statement_id", "revision"),
    CONSTRAINT "ck_adwave_statement_versions_counts" CHECK ("revision" >= 1 AND "employee_count" >= 0 AND "issue_count" >= 0)
);
CREATE INDEX "ix_adwave_statement_versions_run" ON "adwave_payroll_statement_versions"("run_id");
CREATE INDEX "ix_adwave_statement_versions_created_by" ON "adwave_payroll_statement_versions"("created_by_id");
ALTER TABLE "adwave_payroll_statement_versions"
    ADD CONSTRAINT "fk_adwave_statement_versions_statement" FOREIGN KEY ("statement_id") REFERENCES "adwave_payroll_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_statement_versions_run" FOREIGN KEY ("run_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_statement_versions_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Переходы статусов: автор, время, версия, прежний и новый статус, основание.
-- Ключ повтора: тот же запрос того же пользователя возвращает прежнее решение.
CREATE TABLE "adwave_payroll_statement_events" (
    "id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "from_status" "AdwaveStatementStatus",
    "to_status" "AdwaveStatementStatus" NOT NULL,
    "actor_id" UUID NOT NULL,
    "reason" VARCHAR(1000),
    "idempotency_key" VARCHAR(100),
    "request_hash" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_payroll_statement_events_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_statement_events_key" CHECK (("idempotency_key" IS NULL) = ("request_hash" IS NULL))
);
CREATE UNIQUE INDEX "uq_adwave_statement_events_key" ON "adwave_payroll_statement_events"("statement_id", "actor_id", "idempotency_key") WHERE "idempotency_key" IS NOT NULL;
CREATE INDEX "ix_adwave_statement_events_statement" ON "adwave_payroll_statement_events"("statement_id", "created_at");
CREATE INDEX "ix_adwave_statement_events_actor" ON "adwave_payroll_statement_events"("actor_id");
ALTER TABLE "adwave_payroll_statement_events"
    ADD CONSTRAINT "fk_adwave_statement_events_statement" FOREIGN KEY ("statement_id") REFERENCES "adwave_payroll_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_statement_events_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Перенос остатка закрытого месяца: часть нового периода, которая полагается за будущий
-- месяц. Ключ — исходная часть (период и назначение) и целевой месяц: одна часть
-- переносится один раз. Сумма точная и не пересчитывается.
CREATE TABLE "adwave_payroll_carryovers" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "statement_id" UUID NOT NULL,
    "source_revision" INTEGER NOT NULL,
    "source_month" DATE NOT NULL,
    "target_month" DATE NOT NULL,
    "period_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "role_code" VARCHAR(40) NOT NULL,
    "period_starts_on" DATE NOT NULL,
    "from_day" DATE NOT NULL,
    "to_day" DATE NOT NULL,
    "days" INTEGER NOT NULL,
    "period_days" INTEGER NOT NULL,
    "share_percent" DECIMAL(7,4) NOT NULL,
    "full_amount" DECIMAL(24,10) NOT NULL,
    "amount" DECIMAL(24,10) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_payroll_carryovers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_carryovers_months" CHECK (
        "source_month" = date_trunc('month', "source_month")::date
        AND "target_month" = date_trunc('month', "target_month")::date
        AND "target_month" > "source_month"),
    CONSTRAINT "ck_adwave_carryovers_days" CHECK ("days" > 0 AND "period_days" > 0 AND "from_day" <= "to_day")
);
CREATE UNIQUE INDEX "uq_adwave_carryovers_part" ON "adwave_payroll_carryovers"("period_id", "assignment_id", "target_month");
CREATE INDEX "ix_adwave_carryovers_target" ON "adwave_payroll_carryovers"("direction_id", "target_month");
CREATE INDEX "ix_adwave_carryovers_statement" ON "adwave_payroll_carryovers"("statement_id");
CREATE INDEX "ix_adwave_carryovers_period" ON "adwave_payroll_carryovers"("period_id", "project_id");
CREATE INDEX "ix_adwave_carryovers_project" ON "adwave_payroll_carryovers"("project_id");
CREATE INDEX "ix_adwave_carryovers_assignment" ON "adwave_payroll_carryovers"("assignment_id");
CREATE INDEX "ix_adwave_carryovers_employee" ON "adwave_payroll_carryovers"("employee_id");
CREATE INDEX "ix_adwave_carryovers_role" ON "adwave_payroll_carryovers"("project_role_id");
ALTER TABLE "adwave_payroll_carryovers"
    ADD CONSTRAINT "fk_adwave_carryovers_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_carryovers_statement" FOREIGN KEY ("statement_id") REFERENCES "adwave_payroll_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_carryovers_period" FOREIGN KEY ("period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    ADD CONSTRAINT "fk_adwave_carryovers_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_carryovers_assignment" FOREIGN KEY ("assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_carryovers_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_carryovers_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Позднее исправление: поправка в открытом месяце ссылается на исходную ведомость
ALTER TABLE "adwave_pay_adjustments" ADD COLUMN "source_statement_id" UUID;
CREATE INDEX "ix_adwave_adjustments_source_statement" ON "adwave_pay_adjustments"("source_statement_id");
ALTER TABLE "adwave_pay_adjustments"
    ADD CONSTRAINT "fk_adwave_adjustments_source_statement" FOREIGN KEY ("source_statement_id") REFERENCES "adwave_payroll_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

RESET statement_timeout;
RESET lock_timeout;
