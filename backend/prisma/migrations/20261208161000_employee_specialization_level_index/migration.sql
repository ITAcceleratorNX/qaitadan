-- Prisma sends the whole SQL file as one statement; keep the concurrent index isolated.
-- Migration timeouts are configured on the migrator connection.
-- squawk-ignore require-lock-timeout, require-statement-timeout
CREATE INDEX CONCURRENTLY ix_employee_specializations_level
  ON employee_specializations(level);
