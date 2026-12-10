SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Выезды задач (ADR-28 D7): событие календаря «Выезд» принадлежит задаче того же проекта,
-- у него один согласующий. Согласование сбрасывает перенос (trg_events_lifecycle).
-- Новое значение в этой миграции не используется: так ADD VALUE допустим внутри транзакции.
ALTER TYPE "EventType" ADD VALUE 'SHOOT';

ALTER TABLE events
  ADD COLUMN task_id uuid,
  ADD COLUMN approver_user_id uuid;

-- Выезд привязан к задаче и проекту сразу: событие не может уйти в чужой проект
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_tasks_id_project ON tasks (id, project_id);
ALTER TABLE events ADD CONSTRAINT fk_events_task_project
  FOREIGN KEY (task_id, project_id) REFERENCES tasks(id, project_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE events VALIDATE CONSTRAINT fk_events_task_project;
-- У задачи один выезд: перенос меняет его же
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_events_task ON events (task_id, project_id);

ALTER TABLE events ADD CONSTRAINT fk_events_approver
  FOREIGN KEY (approver_user_id) REFERENCES users(id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE events VALIDATE CONSTRAINT fk_events_approver;
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_events_approver ON events (approver_user_id);

-- Задача и согласующий — только у выезда, и у выезда они обязательны
ALTER TABLE events ADD CONSTRAINT ck_events_shoot
  CHECK (((type::text = 'SHOOT') = (task_id IS NOT NULL)) AND ((type::text = 'SHOOT') = (approver_user_id IS NOT NULL))) NOT VALID;
ALTER TABLE events VALIDATE CONSTRAINT ck_events_shoot;

-- Задачу выезда не меняют: событие остаётся при своей задаче
CREATE OR REPLACE FUNCTION protect_work_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.project_id,NEW.client_id,NEW.type,NEW.created_by_id,NEW.created_at,NEW.task_id) IS DISTINCT FROM (OLD.deal_id,OLD.project_id,OLD.client_id,OLD.type,OLD.created_by_id,OLD.created_at,OLD.task_id) THEN
   RAISE EXCEPTION 'Event origin is immutable' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 IF OLD.status IN ('COMPLETED','CANCELLED') AND (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Event is closed' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 IF (NEW.starts_at,NEW.ends_at,NEW.location_or_url,NEW.approver_user_id) IS DISTINCT FROM (OLD.starts_at,OLD.ends_at,OLD.location_or_url,OLD.approver_user_id) AND NEW.approved_at IS NOT NULL THEN
   RAISE EXCEPTION 'New date requires approval' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 RETURN NEW;
END $$;
