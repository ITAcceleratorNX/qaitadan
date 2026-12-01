-- ТЗ №2, чтение журнала доступов (§8.1 плана, PR-2): события одной сущности, новые сверху.
-- Без индекса каждая страница журнала доступов просматривала бы и чужие события.
--
-- squawk-ignore-file require-concurrent-index-creation
-- До запуска, §8.2 плана: система не развёрнута, короткая блокировка записи допустима.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

CREATE INDEX "ix_audit_log_entity_type_id" ON "audit_log"("entity_type", "id");
