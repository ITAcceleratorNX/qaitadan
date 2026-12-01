-- ТЗ №1, миграция 6 «compensation_norms» (§8.1 плана, PR-2):
--   * условия оплаты с датами действия: ставки сотрудников переносятся, старые колонки удаляются;
--   * нормативы загрузки и базовые ставки ролей. Значений нет: их вводит агентство.
--
-- squawk-ignore-file require-concurrent-index-creation, ban-drop-column
-- Индексы создаются на новых таблицах, кроме project_assignments (в ней только демо-строка).
-- Старые колонки удаляются после переноса, клиентов старой схемы нет (§8.2 плана).

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ─── Условия оплаты ─────────────────────────────────────────────────────────

CREATE TYPE "PaymentScheme" AS ENUM ('FIXED', 'PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'PER_UNIT', 'MANUAL');

-- Для составного внешнего ключа: условия и назначение относятся к одному сотруднику
CREATE UNIQUE INDEX "uq_project_assignments_id_employee_id" ON "project_assignments"("id", "employee_id");

CREATE TABLE "payment_terms" (
    "id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "assignment_id" UUID,
    "scheme" "PaymentScheme" NOT NULL,
    "fixed_amount" DECIMAL(14,2),
    "per_project_amount" DECIMAL(14,2),
    "unit_rate" DECIMAL(14,2),
    "work_unit_id" UUID,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'KZT',
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "comment" VARCHAR(500),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payment_terms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_payment_terms_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payment_terms_assignment_employee" FOREIGN KEY ("assignment_id", "employee_id") REFERENCES "project_assignments"("id", "employee_id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payment_terms_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payment_terms_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ck_payment_terms_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
    CONSTRAINT "ck_payment_terms_amounts_non_negative" CHECK ("fixed_amount" >= 0 AND "per_project_amount" >= 0 AND "unit_rate" >= 0),
    CONSTRAINT "ck_payment_terms_valid_period" CHECK ("valid_from" <= "valid_to"),
    -- Единственное место, где описаны поля каждой схемы. ELSE false: новую схему нельзя
    -- добавить, не описав её поля
    CONSTRAINT "ck_payment_terms_scheme_fields" CHECK (
        CASE "scheme"
            WHEN 'FIXED' THEN
                "fixed_amount" IS NOT NULL
                AND num_nonnulls("per_project_amount", "unit_rate", "work_unit_id") = 0
            WHEN 'PER_PROJECT' THEN
                "per_project_amount" IS NOT NULL
                AND num_nonnulls("fixed_amount", "unit_rate", "work_unit_id") = 0
            WHEN 'FIXED_PLUS_PER_PROJECT' THEN
                num_nulls("fixed_amount", "per_project_amount") = 0
                AND num_nonnulls("unit_rate", "work_unit_id") = 0
            WHEN 'PER_UNIT' THEN
                num_nulls("unit_rate", "work_unit_id") = 0
                AND num_nonnulls("fixed_amount", "per_project_amount") = 0
            WHEN 'MANUAL' THEN
                "comment" IS NOT NULL
                AND num_nonnulls("per_project_amount", "unit_rate", "work_unit_id") = 0
            ELSE false
        END
    ),
    -- На одну дату действуют только одни базовые условия сотрудника и одни условия назначения
    CONSTRAINT "ex_payment_terms_base_no_overlap" EXCLUDE USING gist (
        "employee_id" WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    ) WHERE ("assignment_id" IS NULL),
    CONSTRAINT "ex_payment_terms_individual_no_overlap" EXCLUDE USING gist (
        "assignment_id" WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    ) WHERE ("assignment_id" IS NOT NULL)
);

CREATE INDEX "ix_payment_terms_employee_id_valid_from" ON "payment_terms"("employee_id", "valid_from");
CREATE INDEX "ix_payment_terms_assignment_employee" ON "payment_terms"("assignment_id", "employee_id");
CREATE INDEX "ix_payment_terms_work_unit_id" ON "payment_terms"("work_unit_id");
CREATE INDEX "ix_payment_terms_created_by_id" ON "payment_terms"("created_by_id");

CREATE TABLE "payment_term_tiers" (
    "id" UUID NOT NULL,
    "payment_term_id" UUID NOT NULL,
    "from_volume" DECIMAL(12,3) NOT NULL,
    "to_volume" DECIMAL(12,3),
    "rate" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "payment_term_tiers_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_payment_term_tiers_payment_term_id" FOREIGN KEY ("payment_term_id") REFERENCES "payment_terms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ck_payment_term_tiers_volume" CHECK ("from_volume" >= 0 AND "from_volume" < "to_volume"),
    CONSTRAINT "ck_payment_term_tiers_rate_non_negative" CHECK ("rate" >= 0)
);

CREATE UNIQUE INDEX "uq_payment_term_tiers_from_volume" ON "payment_term_tiers"("payment_term_id", "from_volume");

-- Ставка 0 — значение по умолчанию, то есть «не указана»: условий по ней нет.
-- Незнакомая единица не теряется: она остаётся в комментарии, сумма считается вручную
INSERT INTO "payment_terms" (
    "id", "employee_id", "scheme", "fixed_amount", "per_project_amount", "comment", "valid_from", "updated_at"
)
SELECT gen_random_uuid(),
       e."id",
       CASE e.unit WHEN 'месяц' THEN 'FIXED' WHEN 'проект' THEN 'PER_PROJECT' ELSE 'MANUAL' END::"PaymentScheme",
       CASE WHEN e.unit <> 'проект' THEN e."base_rate" END,
       CASE WHEN e.unit = 'проект' THEN e."base_rate" END,
       CASE WHEN e.unit NOT IN ('месяц', 'проект') THEN 'Единица ставки: ' || e."rate_unit" END,
       (e."created_at" AT TIME ZONE 'Asia/Almaty')::date,
       CURRENT_TIMESTAMP
FROM (SELECT *, lower(btrim("rate_unit")) AS unit FROM "employees") AS e
WHERE e."base_rate" <> 0;

ALTER TABLE "employees"
    DROP COLUMN "base_rate",
    DROP COLUMN "rate_unit";

-- ─── Нормативы загрузки ─────────────────────────────────────────────────────

CREATE TYPE "CapacityMetric" AS ENUM ('MAX_ACTIVE_PROJECTS', 'UNITS_PER_MONTH');

CREATE TABLE "capacity_norms" (
    "id" UUID NOT NULL,
    "project_role_id" UUID,
    "employee_id" UUID,
    "direction_id" UUID,
    "metric" "CapacityMetric" NOT NULL,
    "work_unit_id" UUID,
    "value" DECIMAL(12,3) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "capacity_norms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_capacity_norms_project_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_capacity_norms_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_capacity_norms_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_capacity_norms_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_capacity_norms_created_by_id" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ck_capacity_norms_subject" CHECK (num_nonnulls("project_role_id", "employee_id") >= 1),
    CONSTRAINT "ck_capacity_norms_unit" CHECK (("metric" = 'UNITS_PER_MONTH') = ("work_unit_id" IS NOT NULL)),
    CONSTRAINT "ck_capacity_norms_value" CHECK ("value" > 0 AND ("metric" <> 'MAX_ACTIVE_PROJECTS' OR "value" = trunc("value"))),
    CONSTRAINT "ck_capacity_norms_valid_period" CHECK ("valid_from" <= "valid_to"),
    -- NULL в EXCLUDE ни с чем не пересекается, поэтому вместо него — нулевой UUID
    CONSTRAINT "ex_capacity_norms_no_overlap" EXCLUDE USING gist (
        (COALESCE("project_role_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        (COALESCE("employee_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        (COALESCE("direction_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        (COALESCE("work_unit_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        "metric" WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    )
);

CREATE INDEX "ix_capacity_norms_project_role_id" ON "capacity_norms"("project_role_id");
CREATE INDEX "ix_capacity_norms_employee_id" ON "capacity_norms"("employee_id");
CREATE INDEX "ix_capacity_norms_direction_id" ON "capacity_norms"("direction_id");
CREATE INDEX "ix_capacity_norms_work_unit_id" ON "capacity_norms"("work_unit_id");
CREATE INDEX "ix_capacity_norms_created_by_id" ON "capacity_norms"("created_by_id");

-- ─── Базовые ставки ролей ───────────────────────────────────────────────────

CREATE TABLE "role_rate_cards" (
    "id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "direction_id" UUID,
    "base_salary" DECIMAL(14,2) NOT NULL,
    "planned_projects_per_person" DECIMAL(12,3) NOT NULL,
    "rate_per_project" DECIMAL(14,2) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "role_rate_cards_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_role_rate_cards_project_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_role_rate_cards_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ck_role_rate_cards_amounts_non_negative" CHECK ("base_salary" >= 0 AND "rate_per_project" >= 0),
    -- На это число делят оклад, поэтому ноль недопустим
    CONSTRAINT "ck_role_rate_cards_planned_projects" CHECK ("planned_projects_per_person" > 0),
    CONSTRAINT "ck_role_rate_cards_valid_period" CHECK ("valid_from" <= "valid_to"),
    CONSTRAINT "ex_role_rate_cards_no_overlap" EXCLUDE USING gist (
        "project_role_id" WITH =,
        (COALESCE("direction_id", '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
        daterange("valid_from", "valid_to", '[]') WITH &&
    )
);

CREATE INDEX "ix_role_rate_cards_project_role_id" ON "role_rate_cards"("project_role_id");
CREATE INDEX "ix_role_rate_cards_direction_id" ON "role_rate_cards"("direction_id");
