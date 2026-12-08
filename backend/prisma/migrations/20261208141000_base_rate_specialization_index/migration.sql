-- Отдельный statement: Prisma передаёт SQL-файл целиком; таймауты задаёт migrator connection.
-- CREATE INDEX CONCURRENTLY нельзя объединять с SET в этом окружении; таймауты migrator задаёт через параметры подключения.
-- squawk-ignore require-lock-timeout, require-statement-timeout
CREATE INDEX CONCURRENTLY ix_role_rate_cards_specialization_id ON role_rate_cards(specialization_id);
