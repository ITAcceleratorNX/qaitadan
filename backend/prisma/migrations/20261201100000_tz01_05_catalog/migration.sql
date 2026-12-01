-- ТЗ №1, миграция 5 «catalog», и ТЗ №2 (§8.1 плана, PR-2):
--   * направление, единица работ и плановый объём у услуг, пакетов и их позиций;
--   * version у услуг, пакетов и сотрудников: защита от одновременной правки (DATA-5);
--   * коды специализаций и их связь с ролями в проекте (Т8);
--   * направления сотрудников, отметка о согласии и обезличивание (§12.4);
--   * внешнему исполнителю нельзя дать учётную запись (№29).
--
-- Строки остаются на месте. Текст длиннее нового предела не обрезается: миграция остановится.
--
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid, changing-column-type, ban-drop-constraint
-- До запуска, §8.2 плана: система не развёрнута, таблицы маленькие, короткие блокировки допустимы.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ─── Услуги, пакеты и позиции ───────────────────────────────────────────────

ALTER TABLE "services"
    ALTER COLUMN "name" SET DATA TYPE VARCHAR(200),
    ALTER COLUMN "code" SET DATA TYPE VARCHAR(50),
    ALTER COLUMN "description" SET DATA TYPE VARCHAR(2000),
    ALTER COLUMN "billing_unit" SET DATA TYPE VARCHAR(50),
    ALTER COLUMN "work_scope" SET DATA TYPE VARCHAR(500),
    ADD COLUMN "direction_id" UUID,
    ADD COLUMN "work_unit_id" UUID,
    ADD COLUMN "base_volume" DECIMAL(12,3),
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT "fk_services_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_services_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "ck_services_unit_price_non_negative" CHECK ("unit_price" >= 0),
    ADD CONSTRAINT "ck_services_base_volume" CHECK ("base_volume" IS NULL OR ("base_volume" > 0 AND "work_unit_id" IS NOT NULL)),
    ADD CONSTRAINT "ck_services_valid_period" CHECK ("valid_from" <= "valid_to");

CREATE INDEX "ix_services_direction_id" ON "services"("direction_id");
CREATE INDEX "ix_services_work_unit_id" ON "services"("work_unit_id");

ALTER TABLE "packages"
    ALTER COLUMN "name" SET DATA TYPE VARCHAR(200),
    ALTER COLUMN "code" SET DATA TYPE VARCHAR(50),
    ALTER COLUMN "description" SET DATA TYPE VARCHAR(2000),
    ADD COLUMN "direction_id" UUID,
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT "fk_packages_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "ck_packages_price_non_negative" CHECK ("price" >= 0),
    ADD CONSTRAINT "ck_packages_valid_period" CHECK ("valid_from" <= "valid_to");

CREATE INDEX "ix_packages_direction_id" ON "packages"("direction_id");

-- Позиция каталога не может остаться без услуги, поэтому вместо SET NULL — RESTRICT
ALTER TABLE "package_items"
    DROP CONSTRAINT "package_items_service_id_fkey";

ALTER TABLE "package_items"
    ALTER COLUMN "name" SET DATA TYPE VARCHAR(200),
    ALTER COLUMN "work_scope" SET DATA TYPE VARCHAR(500),
    ADD COLUMN "work_unit_id" UUID,
    ADD COLUMN "volume" DECIMAL(12,3),
    ADD CONSTRAINT "fk_package_items_service_id" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_package_items_work_unit_id" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "ck_package_items_source" CHECK (("source" = 'CATALOG') = ("service_id" IS NOT NULL)),
    ADD CONSTRAINT "ck_package_items_quantity_non_negative" CHECK ("quantity" >= 0),
    ADD CONSTRAINT "ck_package_items_unit_price_non_negative" CHECK ("unit_price" >= 0),
    ADD CONSTRAINT "ck_package_items_volume" CHECK ("volume" IS NULL OR ("volume" > 0 AND "work_unit_id" IS NOT NULL));

CREATE INDEX "ix_package_items_service_id" ON "package_items"("service_id");
CREATE INDEX "ix_package_items_work_unit_id" ON "package_items"("work_unit_id");

-- ─── Специализации ──────────────────────────────────────────────────────────

ALTER TABLE "specializations"
    ALTER COLUMN "name" SET DATA TYPE VARCHAR(100),
    ADD COLUMN "code" VARCHAR(50),
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
    ADD CONSTRAINT "ck_specializations_code" CHECK ("code" ~ '^[A-Z][A-Z0-9_]*$'),
    ADD CONSTRAINT "ck_specializations_system_active" CHECK ("code" IS NULL OR "is_active");

CREATE UNIQUE INDEX "uq_specializations_code" ON "specializations"("code");

CREATE INDEX "ix_employee_specializations_specialization_id" ON "employee_specializations"("specialization_id");

-- Если специализация с таким названием уже есть, она получает код, а не дублируется:
-- связи с сотрудниками сохраняются
INSERT INTO "specializations" ("id", "code", "name") VALUES
    (gen_random_uuid(), 'TARGETOLOGIST', 'Таргетолог'),
    (gen_random_uuid(), 'SMM', 'SMM'),
    (gen_random_uuid(), 'DESIGNER', 'Дизайнер'),
    (gen_random_uuid(), 'VIDEOGRAPHER', 'Видеограф'),
    (gen_random_uuid(), 'VIDEO_EDITOR', 'Монтажёр'),
    (gen_random_uuid(), 'WEB_DEVELOPER', 'Сайтолог')
ON CONFLICT ("name") DO UPDATE SET "code" = EXCLUDED."code";

-- Роль в проекте и специализация, которая для неё нужна, имеют одинаковый код
ALTER TABLE "project_roles"
    ADD COLUMN "specialization_id" UUID,
    ADD CONSTRAINT "fk_project_roles_specialization_id" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "ix_project_roles_specialization_id" ON "project_roles"("specialization_id");

UPDATE "project_roles" r
SET "specialization_id" = s."id"
FROM "specializations" s
WHERE s."code" = r."code";

-- ─── Сотрудники ─────────────────────────────────────────────────────────────

CREATE TYPE "EmployeeConsentBasis" AS ENUM ('EMPLOYMENT_CONTRACT', 'SERVICE_CONTRACT', 'WRITTEN', 'OTHER');

ALTER TABLE "employees"
    ALTER COLUMN "full_name" SET DATA TYPE VARCHAR(200),
    ALTER COLUMN "position" SET DATA TYPE VARCHAR(100),
    ALTER COLUMN "email" SET DATA TYPE VARCHAR(254),
    ALTER COLUMN "phone" SET DATA TYPE VARCHAR(50),
    ALTER COLUMN "notes" SET DATA TYPE VARCHAR(2000),
    ADD COLUMN "is_organization" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "consent_given_on" DATE,
    ADD COLUMN "consent_basis" "EmployeeConsentBasis",
    ADD COLUMN "consent_document_ref" VARCHAR(300),
    ADD COLUMN "anonymized_at" TIMESTAMPTZ(3),
    ADD COLUMN "anonymized_by_id" UUID,
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
    ADD CONSTRAINT "fk_employees_anonymized_by_id" FOREIGN KEY ("anonymized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    ADD CONSTRAINT "ck_employees_external_no_account" CHECK ("category" = 'STAFF' OR "user_id" IS NULL),
    ADD CONSTRAINT "ck_employees_organization_external" CHECK ("category" = 'FREELANCER' OR NOT "is_organization"),
    ADD CONSTRAINT "ck_employees_consent" CHECK (
        ("consent_given_on" IS NULL) = ("consent_basis" IS NULL)
        AND ("consent_document_ref" IS NULL OR "consent_basis" IS NOT NULL)
    ),
    ADD CONSTRAINT "ck_employees_anonymized" CHECK (
        "anonymized_at" IS NULL
        OR (NOT "is_active" AND num_nonnulls("user_id", "email", "phone", "notes", "consent_document_ref") = 0)
    );

CREATE INDEX "ix_employees_anonymized_by_id" ON "employees"("anonymized_by_id");

CREATE TABLE "employee_directions" (
    "employee_id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,

    CONSTRAINT "employee_directions_pkey" PRIMARY KEY ("employee_id","direction_id"),
    CONSTRAINT "fk_employee_directions_employee_id" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fk_employee_directions_direction_id" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "ix_employee_directions_direction_id" ON "employee_directions"("direction_id");
