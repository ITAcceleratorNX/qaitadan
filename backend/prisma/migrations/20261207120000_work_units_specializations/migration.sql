SET lock_timeout = '1s';
SET statement_timeout = '30s';

-- Существующие объёмы используют numeric(..., 3). Сохраняем правила для прежних единиц.
ALTER TABLE "work_units"
    ADD COLUMN "quantity_precision" integer NOT NULL DEFAULT 3;

ALTER TABLE "work_units"
    ADD CONSTRAINT "ck_work_units_quantity_precision"
        CHECK ("quantity_precision" BETWEEN 0 AND 3) NOT VALID;

ALTER TABLE "work_units" VALIDATE CONSTRAINT "ck_work_units_quantity_precision";

-- До этой миграции код был признаком системной специализации.
ALTER TABLE "specializations"
    ADD COLUMN "is_system" boolean NOT NULL DEFAULT false;

UPDATE "specializations" SET "is_system" = true WHERE "code" IS NOT NULL;

-- Проверяем новое правило до замены старого, не удерживая ACCESS EXCLUSIVE на время сканирования.
ALTER TABLE "specializations"
    ADD CONSTRAINT "ck_specializations_system_active_v2"
        CHECK (NOT "is_system" OR ("is_active" AND "code" IS NOT NULL)) NOT VALID;

ALTER TABLE "specializations" VALIDATE CONSTRAINT "ck_specializations_system_active_v2";

-- Атомарная замена уже проверенным правилом: активность теперь обязательна именно для is_system.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE "specializations" DROP CONSTRAINT "ck_specializations_system_active";
-- Промежуточное имя v2 существует только внутри этой миграции; итоговое имя сохраняется.
-- squawk-ignore renaming-object
ALTER TABLE "specializations" RENAME CONSTRAINT "ck_specializations_system_active_v2" TO "ck_specializations_system_active";
COMMIT;

-- Без явных связей специализация общая для всех направлений.
CREATE TABLE "specialization_directions" (
    "specialization_id" uuid NOT NULL,
    "direction_id" uuid NOT NULL,
    CONSTRAINT "specialization_directions_pkey" PRIMARY KEY ("specialization_id", "direction_id"),
    CONSTRAINT "fk_specialization_directions_specialization_id"
        FOREIGN KEY ("specialization_id") REFERENCES "specializations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_specialization_directions_direction_id"
        FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Таблица создана выше и ещё пуста; существующие записи приложения не блокируются.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_specialization_directions_direction_id" ON "specialization_directions"("direction_id");

INSERT INTO "work_units" ("id", "code", "name", "quantity_precision", "sort_order", "updated_at") VALUES
    (gen_random_uuid(), 'PROJECT', 'Проект', 0, 80, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'CONTENT_UNIT', 'Контентная единица', 0, 90, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'VISIT', 'Выезд', 0, 100, CURRENT_TIMESTAMP),
    (gen_random_uuid(), 'VIDEO', 'Ролик', 0, 110, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;

INSERT INTO "specializations" ("id", "code", "name")
SELECT gen_random_uuid(), entry.code, entry.name
FROM (VALUES
    ('OPERATIONS_MARKETER', 'Операционный маркетолог'),
    ('TRAFFIC_TEAM_LEAD', 'Тимлид трафика')
) AS entry(code, name)
WHERE NOT EXISTS (
    SELECT 1 FROM "specializations" s
    WHERE replace(lower(s."name"), 'ё', 'е') = replace(lower(entry.name), 'ё', 'е')
)
ON CONFLICT DO NOTHING;

RESET statement_timeout;
RESET lock_timeout;
