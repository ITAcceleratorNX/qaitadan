SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Отмена выезда (ADR-28 D7): отменённый выезд остаётся в истории, у задачи может
-- появиться новый. Уникален только действующий выезд задачи.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_events_task_project ON events (task_id, project_id);
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_events_open_shoot ON events (task_id)
  WHERE task_id IS NOT NULL AND status IN ('PLANNED', 'CONFIRMED');
DROP INDEX uq_events_task;
