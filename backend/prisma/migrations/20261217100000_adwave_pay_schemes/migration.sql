SET lock_timeout = '5s';
SET statement_timeout = '60s';
-- Все таблицы с индексами и внешними ключами создаются этой миграцией и пусты:
-- проверка ключей и построение индексов не блокируют рабочие данные.
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid
-- CreateEnum
CREATE TYPE "AdwaveSchemeStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "AdwaveValueState" AS ENUM ('SET', 'NOT_APPLICABLE', 'NEEDS_CLARIFICATION');

-- CreateTable
CREATE TABLE "adwave_pay_schemes" (
    "id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "direction_id" UUID NOT NULL,
    "project_role_id" UUID NOT NULL,
    "grade" "CapacityLevel",
    "status" "AdwaveSchemeStatus" NOT NULL DEFAULT 'DRAFT',
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "source_id" UUID,
    "reason" VARCHAR(500) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "adwave_pay_schemes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "adwave_pay_components" (
    "service_id" UUID,
    "scheme_id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "state" "AdwaveValueState" NOT NULL,
    "amount" DECIMAL(14,2),
    "percent" DECIMAL(7,4),

    CONSTRAINT "adwave_pay_components_pkey" PRIMARY KEY ("scheme_id","code")
);

-- CreateTable
CREATE TABLE "adwave_pay_tiers" (
    "scheme_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "lower" INTEGER NOT NULL,
    "upper" INTEGER,
    "amount" DECIMAL(14,2),
    "percent" DECIMAL(7,4),

    CONSTRAINT "adwave_pay_tiers_pkey" PRIMARY KEY ("scheme_id","position")
);

-- CreateIndex
CREATE INDEX "adwave_pay_schemes_direction_id_project_role_id_grade_valid_idx" ON "adwave_pay_schemes"("direction_id", "project_role_id", "grade", "valid_from");

-- AddForeignKey
ALTER TABLE "adwave_pay_schemes" ADD CONSTRAINT "adwave_pay_schemes_direction_id_fkey" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adwave_pay_schemes" ADD CONSTRAINT "adwave_pay_schemes_project_role_id_fkey" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adwave_pay_schemes" ADD CONSTRAINT "adwave_pay_schemes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adwave_pay_schemes" ADD CONSTRAINT "adwave_pay_schemes_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adwave_pay_components" ADD CONSTRAINT "adwave_pay_components_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adwave_pay_components" ADD CONSTRAINT "adwave_pay_components_scheme_id_fkey" FOREIGN KEY ("scheme_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "adwave_pay_tiers" ADD CONSTRAINT "adwave_pay_tiers_scheme_id_fkey" FOREIGN KEY ("scheme_id") REFERENCES "adwave_pay_schemes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Копирайтер — исполнитель: у него специализация с тем же кодом (ТЗ №2, Т8),
-- место в списке — после остальных ролей.
-- Специализация роли исполнителя системная, как у остальных (её нельзя отправить в архив).
INSERT INTO specializations (id, code, name, is_system)
SELECT gen_random_uuid(), 'COPYWRITER', 'Копирайтер', true
WHERE NOT EXISTS (
    SELECT 1 FROM specializations s
    WHERE replace(lower(s.name), 'ё', 'е') = 'копирайтер'
)
ON CONFLICT DO NOTHING;

INSERT INTO project_roles (id, code, name, sort_order, specialization_id, updated_at)
SELECT gen_random_uuid(), 'COPYWRITER', 'Копирайтер', 90,
    (SELECT id FROM specializations WHERE code = 'COPYWRITER'), CURRENT_TIMESTAMP
ON CONFLICT (code) DO NOTHING;

-- Индексы внешних ключей (§5.1 плана): проверка удаления и выборки по ссылке без полного просмотра
CREATE INDEX "adwave_pay_schemes_project_role_id_idx" ON "adwave_pay_schemes"("project_role_id");
CREATE INDEX "adwave_pay_schemes_created_by_id_idx" ON "adwave_pay_schemes"("created_by_id");
CREATE INDEX "adwave_pay_schemes_source_id_idx" ON "adwave_pay_schemes"("source_id");
CREATE INDEX "adwave_pay_components_service_id_idx" ON "adwave_pay_components"("service_id");
