-- Отдельный statement: Prisma отправляет файл одним запросом, CONCURRENTLY запрещён в блоке.
-- CONCURRENTLY не блокирует запись. SET в этом файле создаёт implicit transaction;
-- session timeouts задаются через options подключения migrator при эксплуатации.
-- squawk-ignore require-lock-timeout, require-statement-timeout
CREATE UNIQUE INDEX CONCURRENTLY "uq_package_items_service" ON "package_items"("package_id", "service_id");
