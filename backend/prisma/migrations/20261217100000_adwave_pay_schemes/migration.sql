SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ТЗ 2.1 AdWave: схемы оплаты, индивидуальные условия, доли и закреплённые ставки назначений,
-- данные периода. Начислений не создаёт, действующие начисления и закрытые месяцы не меняет.

-- Направление со схемами оплаты AdWave: правило — данные направления, а не его код.
ALTER TABLE "directions" ADD COLUMN "adwave_pay" BOOLEAN NOT NULL DEFAULT false;
UPDATE "directions" SET "adwave_pay" = true WHERE "code" = 'ADWAVE';

-- Роль для индивидуального процента копирайтера; в конце справочника
INSERT INTO project_roles (id, code, name, sort_order, updated_at)
SELECT gen_random_uuid(), 'COPYWRITER', 'Копирайтер',
       COALESCE(MAX(sort_order), 0) + 10, CURRENT_TIMESTAMP
FROM project_roles
ON CONFLICT (code) DO NOTHING;

CREATE TYPE "AdwaveSchemeStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "AdwaveValueState" AS ENUM ('SET', 'NOT_APPLICABLE', 'NEEDS_CLARIFICATION');
CREATE TYPE "AdwaveRateSource" AS ENUM ('EMPLOYEE_TERMS', 'TRANSFER');
CREATE TYPE "AdwaveChurnReason" AS ENUM ('OUR_FAULT', 'NOT_OUR_FAULT');

-- ─── Шаблоны (схемы) ────────────────────────────────────────────────────────────
CREATE TABLE "adwave_pay_schemes" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "direction_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "grade" "CapacityLevel",
    "status" "AdwaveSchemeStatus" NOT NULL DEFAULT 'DRAFT',
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "bonus_step" SMALLINT NOT NULL DEFAULT 3,
    "source_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "adwave_pay_schemes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_schemes_dates" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from"),
    CONSTRAINT "ck_adwave_schemes_bonus_step" CHECK ("bonus_step" > 0)
);
CREATE INDEX "ix_adwave_schemes_scope" ON "adwave_pay_schemes"("direction_id", "project_role_id", "grade", "valid_from");
CREATE INDEX "ix_adwave_schemes_role" ON "adwave_pay_schemes"("project_role_id");
CREATE INDEX "ix_adwave_schemes_created_by" ON "adwave_pay_schemes"("created_by_id");
CREATE INDEX "ix_adwave_schemes_source" ON "adwave_pay_schemes"("source_id");
ALTER TABLE "adwave_pay_schemes"
    ADD CONSTRAINT "fk_adwave_schemes_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_schemes_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_schemes_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_schemes_source" FOREIGN KEY ("source_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- Опубликованные версии одной области не пересекаются: [valid_from, valid_to)
    ADD CONSTRAINT "ex_adwave_schemes_published" EXCLUDE USING gist (
        "direction_id" WITH =, "project_role_id" WITH =, (COALESCE("grade", 'JUNIOR')) WITH =, ("grade" IS NULL) WITH =,
        daterange("valid_from", "valid_to", '[)') WITH &&
    ) WHERE ("status" = 'PUBLISHED');

CREATE TABLE "adwave_pay_components" (
    "scheme_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "state" "AdwaveValueState" NOT NULL,
    "amount" DECIMAL(14,2),
    "percent" DECIMAL(7,4),
    "service_id" UUID,
    CONSTRAINT "adwave_pay_components_pkey" PRIMARY KEY ("scheme_id", "code"),
    CONSTRAINT "ck_adwave_components_values" CHECK (
        ("state" = 'SET') = ("amount" IS NOT NULL OR "percent" IS NOT NULL)
        AND NOT ("amount" IS NOT NULL AND "percent" IS NOT NULL)
        AND ("amount" IS NULL OR "amount" >= 0)
        AND ("percent" IS NULL OR "percent" BETWEEN 0 AND 100)
    )
);
CREATE INDEX "ix_adwave_components_service" ON "adwave_pay_components"("service_id");
ALTER TABLE "adwave_pay_components"
    ADD CONSTRAINT "fk_adwave_components_scheme" FOREIGN KEY ("scheme_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_components_service" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Шкалы: качество таргетолога (баллы 0–15 → доля, %) и оклад тимлида (проекты → сумма)
CREATE TABLE "adwave_pay_tiers" (
    "scheme_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "lower" INTEGER NOT NULL,
    "upper" INTEGER,
    "amount" DECIMAL(14,2),
    "percent" DECIMAL(7,4),
    CONSTRAINT "adwave_pay_tiers_pkey" PRIMARY KEY ("scheme_id", "position"),
    CONSTRAINT "ck_adwave_tiers_values" CHECK (
        "lower" >= 0 AND ("upper" IS NULL OR "upper" >= "lower")
        AND NOT ("amount" IS NOT NULL AND "percent" IS NOT NULL)
        AND ("amount" IS NULL OR "amount" >= 0)
        AND ("percent" IS NULL OR "percent" BETWEEN 0 AND 100)
    )
);
ALTER TABLE "adwave_pay_tiers"
    ADD CONSTRAINT "fk_adwave_tiers_scheme" FOREIGN KEY ("scheme_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Индивидуальные условия сотрудника ───────────────────────────────────────────
-- Версия не переписывается: новая закрывает предыдущую в день своего начала.
CREATE TABLE "adwave_employee_terms" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "grade" "CapacityLevel",
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "scheme_id" UUID,
    "previous_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "adwave_employee_terms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_terms_dates" CHECK ("valid_to" IS NULL OR "valid_to" > "valid_from"),
    CONSTRAINT "ex_adwave_terms_no_overlap" EXCLUDE USING gist (
        "employee_id" WITH =, "direction_id" WITH =, "project_role_id" WITH =,
        daterange("valid_from", "valid_to", '[)') WITH &&
    )
);
CREATE UNIQUE INDEX "uq_adwave_terms_previous" ON "adwave_employee_terms"("previous_id");
CREATE INDEX "ix_adwave_terms_employee" ON "adwave_employee_terms"("employee_id", "project_role_id", "valid_from");
CREATE INDEX "ix_adwave_terms_direction" ON "adwave_employee_terms"("direction_id");
CREATE INDEX "ix_adwave_terms_role" ON "adwave_employee_terms"("project_role_id");
CREATE INDEX "ix_adwave_terms_scheme" ON "adwave_employee_terms"("scheme_id");
CREATE INDEX "ix_adwave_terms_created_by" ON "adwave_employee_terms"("created_by_id");
ALTER TABLE "adwave_employee_terms"
    ADD CONSTRAINT "fk_adwave_terms_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_terms_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_terms_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_terms_scheme" FOREIGN KEY ("scheme_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_terms_previous" FOREIGN KEY ("previous_id") REFERENCES "adwave_employee_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_terms_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "adwave_employee_term_values" (
    "term_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "state" "AdwaveValueState" NOT NULL,
    "amount" DECIMAL(14,2),
    "percent" DECIMAL(7,4),
    "service_id" UUID,
    -- Значение изменено вручную и отличается от шаблона
    "overridden" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "adwave_employee_term_values_pkey" PRIMARY KEY ("term_id", "code"),
    CONSTRAINT "ck_adwave_term_values" CHECK (
        ("state" = 'SET') = ("amount" IS NOT NULL OR "percent" IS NOT NULL)
        AND NOT ("amount" IS NOT NULL AND "percent" IS NOT NULL)
        AND ("amount" IS NULL OR "amount" >= 0)
        AND ("percent" IS NULL OR "percent" BETWEEN 0 AND 100)
    )
);
CREATE INDEX "ix_adwave_term_values_service" ON "adwave_employee_term_values"("service_id");
ALTER TABLE "adwave_employee_term_values"
    ADD CONSTRAINT "fk_adwave_term_values_term" FOREIGN KEY ("term_id") REFERENCES "adwave_employee_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_term_values_service" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Доля участия в назначении ───────────────────────────────────────────────────
ALTER TABLE "project_assignments" ADD COLUMN "share_percent" DECIMAL(7,4) NOT NULL DEFAULT 100;
ALTER TABLE "project_assignments" ADD CONSTRAINT "ck_assignments_share"
    CHECK ("share_percent" > 0 AND "share_percent" <= 100);
-- Назначение, из которого передано участие (полная или частичная передача). По цепочке
-- восстанавливается исходная ставка.
ALTER TABLE "project_assignments" ADD COLUMN "transfer_source_id" UUID;
CREATE INDEX "ix_assignments_transfer_source" ON "project_assignments"("transfer_source_id");
ALTER TABLE "project_assignments" ADD CONSTRAINT "fk_assignments_transfer_source"
    FOREIGN KEY ("transfer_source_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Закреплённая ставка назначения ──────────────────────────────────────────────
-- Одна на назначение и период: для нового периода условия подбираются заново на дату начала
-- участия в нём. Пишется один раз; повторная проверка возвращает её же. Начислением не является.
CREATE TABLE "adwave_assignment_rates" (
    "assignment_id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "share_percent" DECIMAL(7,4) NOT NULL,
    "employee_grade" "CapacityLevel",
    "rate_grade" "CapacityLevel",
    "source" "AdwaveRateSource" NOT NULL,
    "employee_term_id" UUID NOT NULL,
    "origin_assignment_id" UUID,
    "parameters" JSONB NOT NULL,
    "fixed_by_id" UUID,
    "fixed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_assignment_rates_pkey" PRIMARY KEY ("assignment_id", "period_id"),
    CONSTRAINT "ck_adwave_rates_source" CHECK (("source" = 'TRANSFER') = ("origin_assignment_id" IS NOT NULL))
);
CREATE INDEX "ix_adwave_rates_project" ON "adwave_assignment_rates"("project_id");
CREATE INDEX "ix_adwave_rates_period" ON "adwave_assignment_rates"("period_id");
CREATE INDEX "ix_adwave_rates_employee" ON "adwave_assignment_rates"("employee_id");
CREATE INDEX "ix_adwave_rates_role" ON "adwave_assignment_rates"("project_role_id");
CREATE INDEX "ix_adwave_rates_term" ON "adwave_assignment_rates"("employee_term_id");
CREATE INDEX "ix_adwave_rates_origin" ON "adwave_assignment_rates"("origin_assignment_id");
CREATE INDEX "ix_adwave_rates_fixed_by" ON "adwave_assignment_rates"("fixed_by_id");
ALTER TABLE "adwave_assignment_rates"
    ADD CONSTRAINT "fk_adwave_rates_assignment" FOREIGN KEY ("assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_period" FOREIGN KEY ("period_id") REFERENCES "project_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_role" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_term" FOREIGN KEY ("employee_term_id") REFERENCES "adwave_employee_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_origin" FOREIGN KEY ("origin_assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_rates_fixed_by" FOREIGN KEY ("fixed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Передача участия: ключ повтора ──────────────────────────────────────────────
CREATE TABLE "adwave_transfers" (
    "idempotency_key" VARCHAR(100) NOT NULL,
    "actor_id" UUID NOT NULL,
    "source_assignment_id" UUID NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "result" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_transfers_pkey" PRIMARY KEY ("actor_id", "idempotency_key")
);
CREATE INDEX "ix_adwave_transfers_source" ON "adwave_transfers"("source_assignment_id");
ALTER TABLE "adwave_transfers"
    ADD CONSTRAINT "fk_adwave_transfers_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_transfers_source" FOREIGN KEY ("source_assignment_id") REFERENCES "project_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Данные периода AdWave ───────────────────────────────────────────────────────
CREATE TABLE "adwave_period_facts" (
    "period_id" UUID NOT NULL,
    "service_id" UUID,
    "is_temporary" BOOLEAN NOT NULL DEFAULT false,
    "project_amount" DECIMAL(14,2),
    "contract_fixed_amount" DECIMAL(14,2),
    "kpi_amount" DECIMAL(14,2),
    "is_refund" BOOLEAN NOT NULL DEFAULT false,
    "terminated_on" DATE,
    "churn_reason" "AdwaveChurnReason",
    "suspended_on" DATE,
    "suspension_price" DECIMAL(14,2),
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "adwave_period_facts_pkey" PRIMARY KEY ("period_id"),
    CONSTRAINT "ck_adwave_period_amounts" CHECK (
        ("project_amount" IS NULL OR "project_amount" >= 0)
        AND ("contract_fixed_amount" IS NULL OR "contract_fixed_amount" >= 0)
        AND ("kpi_amount" IS NULL OR "kpi_amount" >= 0)
        AND ("suspension_price" IS NULL OR "suspension_price" >= 0)
    ),
    CONSTRAINT "ck_adwave_period_suspension" CHECK ("suspension_price" IS NULL OR "suspended_on" IS NOT NULL)
);
CREATE INDEX "ix_adwave_period_facts_service" ON "adwave_period_facts"("service_id");
CREATE INDEX "ix_adwave_period_facts_updated_by" ON "adwave_period_facts"("updated_by_id");
ALTER TABLE "adwave_period_facts"
    ADD CONSTRAINT "fk_adwave_period_facts_period" FOREIGN KEY ("period_id") REFERENCES "project_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_period_facts_service" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_period_facts_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
