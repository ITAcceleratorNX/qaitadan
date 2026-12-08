SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Новые таблицы пусты, проверки внешних ключей и их индексы безопасны.
-- squawk-ignore-file adding-foreign-key-constraint

-- До изменения схемы проверяем дубли, которые нельзя слить без решения владельца.
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM package_items WHERE service_id IS NOT NULL GROUP BY package_id, service_id HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'Resolve duplicate services in existing packages before migration';
    END IF;
END $$;

-- Отсутствующая цена отличается от явно заданного нуля.
-- squawk-ignore ban-drop-not-null
ALTER TABLE "services" ALTER COLUMN "unit_price" DROP NOT NULL;

-- Отсутствующая цена отличается от явно заданного нуля.
-- squawk-ignore ban-drop-not-null
ALTER TABLE "packages" ALTER COLUMN "price" DROP NOT NULL;

-- CreateTable
CREATE TABLE "service_specializations" (
    "service_id" UUID NOT NULL,
    "specialization_id" UUID NOT NULL,

    CONSTRAINT "service_specializations_pkey" PRIMARY KEY ("service_id","specialization_id")
);

-- CreateTable
CREATE TABLE "catalog_price_versions" (
    "id" UUID NOT NULL,
    "service_id" UUID,
    "package_id" UUID,
    "amount" DECIMAL(14,2),
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" UUID,

    CONSTRAINT "catalog_price_versions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
-- Индекс новой пустой таблицы.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_catalog_prices_service" ON "catalog_price_versions"("service_id");

-- CreateIndex
-- Индекс новой пустой таблицы.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_catalog_prices_package" ON "catalog_price_versions"("package_id");


-- AddForeignKey
ALTER TABLE "service_specializations" ADD CONSTRAINT "fk_service_specializations_service" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;
ALTER TABLE "service_specializations" VALIDATE CONSTRAINT "fk_service_specializations_service";

-- AddForeignKey
ALTER TABLE "service_specializations" ADD CONSTRAINT "fk_service_specializations_specialization" FOREIGN KEY ("specialization_id") REFERENCES "specializations"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "service_specializations" VALIDATE CONSTRAINT "fk_service_specializations_specialization";

-- AddForeignKey
ALTER TABLE "catalog_price_versions" ADD CONSTRAINT "fk_catalog_prices_service" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "catalog_price_versions" VALIDATE CONSTRAINT "fk_catalog_prices_service";

-- AddForeignKey
ALTER TABLE "catalog_price_versions" ADD CONSTRAINT "fk_catalog_prices_package" FOREIGN KEY ("package_id") REFERENCES "packages"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE "catalog_price_versions" VALIDATE CONSTRAINT "fk_catalog_prices_package";


ALTER TABLE "catalog_price_versions"
    ADD CONSTRAINT "ck_catalog_prices_subject" CHECK (num_nonnulls(service_id, package_id) = 1) NOT VALID,
    ADD CONSTRAINT "ck_catalog_prices_amount" CHECK (amount >= 0) NOT VALID,
    ADD CONSTRAINT "ck_catalog_prices_period" CHECK (valid_to IS NULL OR valid_to >= valid_from) NOT VALID;
ALTER TABLE "catalog_price_versions" VALIDATE CONSTRAINT "ck_catalog_prices_subject";
ALTER TABLE "catalog_price_versions" VALIDATE CONSTRAINT "ck_catalog_prices_amount";
ALTER TABLE "catalog_price_versions" VALIDATE CONSTRAINT "ck_catalog_prices_period";
ALTER TABLE "catalog_price_versions"
    ADD CONSTRAINT "ex_catalog_prices_service" EXCLUDE USING gist
        (service_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&) WHERE (service_id IS NOT NULL),
    ADD CONSTRAINT "ex_catalog_prices_package" EXCLUDE USING gist
        (package_id WITH =, daterange(valid_from, valid_to, '[]') WITH &&) WHERE (package_id IS NOT NULL);

INSERT INTO catalog_price_versions (id, service_id, amount, valid_from)
SELECT gen_random_uuid(), id, unit_price, (created_at AT TIME ZONE 'Asia/Almaty')::date FROM services;
INSERT INTO catalog_price_versions (id, package_id, amount, valid_from)
SELECT gen_random_uuid(), id, price, (created_at AT TIME ZONE 'Asia/Almaty')::date FROM packages;

-- Сохраняем прежний ручной состав для истории; для нового выбора его надо исправить.
UPDATE packages p SET is_active = false, version = version + 1
WHERE is_active AND NOT EXISTS (SELECT 1 FROM package_items i WHERE i.package_id = p.id AND i.source = 'CATALOG');


ALTER TABLE "catalog_price_versions" ADD CONSTRAINT "fk_catalog_prices_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;
ALTER TABLE "catalog_price_versions" VALIDATE CONSTRAINT "fk_catalog_prices_created_by";

-- Индексы новых таблиц для проверок ссылочной целостности.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_service_specializations_specialization" ON "service_specializations"("specialization_id");
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_catalog_prices_created_by" ON "catalog_price_versions"("created_by_id");

RESET statement_timeout;
RESET lock_timeout;
