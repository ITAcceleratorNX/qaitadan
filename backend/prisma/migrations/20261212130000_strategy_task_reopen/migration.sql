SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Системная задача стратсессии (ADR-28 D8): отмена события возвращает её из «В работе»
-- в «Поставлена» — организатор ждёт новой даты. Обратный переход разрешён только этому
-- типу задач: обычную задачу так не вернуть.
CREATE OR REPLACE FUNCTION protect_work_task() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  mutable text[] := ARRAY['status','assigner_user_id','submitted_at','accepted_at','cancelled_at','cancel_reason',
    'deleted_at','deleted_by_id','version','updated_at','updated_by_id',
    'title','description','due_at','planned_volume','assignee_employee_id','assignment_id'];
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.scope_item_id IS NOT NULL AND NEW.work_unit_id IS DISTINCT FROM (SELECT work_unit_id FROM project_scope_items WHERE id=NEW.scope_item_id) THEN
     RAISE EXCEPTION 'Task unit differs from scope' USING ERRCODE='23514',HINT='ck_tasks_scope_unit';
   END IF;
   IF NEW.status<>'ASSIGNED' THEN RAISE EXCEPTION 'New task must be assigned' USING ERRCODE='23514',HINT='trg_tasks_lifecycle'; END IF;
   RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-mutable) IS DISTINCT FROM (to_jsonb(OLD)-mutable) THEN
   RAISE EXCEPTION 'Task origin is immutable' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF (OLD.status IN ('ACCEPTED','CANCELLED') OR OLD.deleted_at IS NOT NULL) AND
    (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Task is closed' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF (NEW.title,NEW.description,NEW.due_at,NEW.planned_volume) IS DISTINCT FROM (OLD.title,OLD.description,OLD.due_at,OLD.planned_volume)
    AND OLD.status NOT IN ('ASSIGNED','IN_PROGRESS','REWORK') THEN
   RAISE EXCEPTION 'Task fields are locked on review' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF (NEW.assignee_employee_id,NEW.assignment_id) IS DISTINCT FROM (OLD.assignee_employee_id,OLD.assignment_id) THEN
   IF OLD.status NOT IN ('ASSIGNED','IN_PROGRESS','REWORK') OR NEW.status<>'ASSIGNED' THEN
     RAISE EXCEPTION 'Only an open task not on review is reassigned' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
   END IF;
 ELSIF NEW.status<>OLD.status AND NOT (
   (OLD.status IN ('ASSIGNED','REWORK') AND NEW.status='IN_PROGRESS') OR
   (OLD.status IN ('IN_PROGRESS','REWORK') AND NEW.status='ON_REVIEW') OR
   (OLD.status='ON_REVIEW' AND NEW.status IN ('REWORK','ACCEPTED')) OR
   (OLD.status IN ('IN_PROGRESS','ON_REVIEW','REWORK') AND NEW.status='CANCELLED') OR
   (OLD.status='IN_PROGRESS' AND NEW.status='ASSIGNED' AND NEW.type='STRATEGY_SESSION')) THEN
   RAISE EXCEPTION 'Invalid task transition' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 RETURN NEW;
END $$;
