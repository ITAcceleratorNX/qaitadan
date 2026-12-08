-- Один statement для Prisma: SET вместе с CONCURRENTLY создаёт запрещённую implicit transaction.
-- Таймауты задаются в options подключения migrator, как описано в docs/migrations.md.
-- squawk-ignore require-lock-timeout, require-statement-timeout
CREATE INDEX CONCURRENTLY ix_capacity_norms_specialization ON capacity_norms(specialization_id);
