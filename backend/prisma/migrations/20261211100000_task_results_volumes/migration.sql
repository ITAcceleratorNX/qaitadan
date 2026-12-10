SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Задачник (ADR-28, план задач D1–D6): назначение исполнителя в учитываемой задаче,
-- неизменяемые версии результата с длительностями и файлами, снимок приёмки для
-- оснований начислений, комментарии и защита объёма от двойного учёта.

-- ─── Единица работ: длительность каждой штуки при сдаче (В2) ─────────────────
ALTER TABLE work_units ADD COLUMN tracks_duration boolean NOT NULL DEFAULT false;

-- ─── Назначение исполнителя в задаче (D1) ─────────────────────────────────────
ALTER TABLE tasks ADD COLUMN assignment_id uuid;

-- Учитываемая задача (позиция с единицей работ) получает назначение своего исполнителя, которому распределена
-- позиция. Триггер запрещает менять основание задачи, поэтому на время переноса он
-- отключён (транзакция миграции, система до запуска без реальных данных, §8 плана ТЗ №1).
ALTER TABLE tasks DISABLE TRIGGER trg_tasks_lifecycle;
UPDATE tasks t SET assignment_id = (
  SELECT sa.assignment_id
  FROM project_scope_item_assignments sa
  JOIN project_assignments a ON a.id = sa.assignment_id
  WHERE sa.scope_item_id = t.scope_item_id AND a.employee_id = t.assignee_employee_id
  ORDER BY a.valid_from DESC, a.id
  LIMIT 1
)
WHERE t.scope_item_id IS NOT NULL AND t.work_unit_id IS NOT NULL;
ALTER TABLE tasks ENABLE TRIGGER trg_tasks_lifecycle;

-- Предохранитель: учитываемую задачу без распределения или плана не угадываем.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM tasks
    WHERE scope_item_id IS NOT NULL AND work_unit_id IS NOT NULL
      AND (assignment_id IS NULL OR planned_volume IS NULL)
  ) THEN
    RAISE EXCEPTION 'Учитываемые задачи без распределения объёма или плана: распределите позицию исполнителю и повторите миграцию (ADR-28)';
  END IF;
END $$;

ALTER TABLE tasks ADD CONSTRAINT ck_tasks_counted
  CHECK (scope_item_id IS NULL OR work_unit_id IS NULL OR (assignment_id IS NOT NULL AND planned_volume IS NOT NULL)) NOT VALID;
ALTER TABLE tasks VALIDATE CONSTRAINT ck_tasks_counted;
-- У задачи по сделке назначения нет: составной FK с NULL проекта не проверялся бы.
ALTER TABLE tasks ADD CONSTRAINT ck_tasks_assignment_project
  CHECK (assignment_id IS NULL OR project_id IS NOT NULL) NOT VALID;
ALTER TABLE tasks VALIDATE CONSTRAINT ck_tasks_assignment_project;

ALTER TABLE tasks ADD CONSTRAINT fk_tasks_assignment_employee
  FOREIGN KEY (assignment_id, assignee_employee_id) REFERENCES project_assignments(id, employee_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE tasks VALIDATE CONSTRAINT fk_tasks_assignment_employee;
ALTER TABLE tasks ADD CONSTRAINT fk_tasks_assignment_project
  FOREIGN KEY (assignment_id, project_id) REFERENCES project_assignments(id, project_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE tasks VALIDATE CONSTRAINT fk_tasks_assignment_project;
-- Объём этому назначению распределён: строка распределения существует.
ALTER TABLE tasks ADD CONSTRAINT fk_tasks_allocation
  FOREIGN KEY (scope_item_id, assignment_id) REFERENCES project_scope_item_assignments(scope_item_id, assignment_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE tasks VALIDATE CONSTRAINT fk_tasks_allocation;

-- Индексы внешних ключей; таблица до запуска не содержит реальных данных (§8 плана ТЗ №1).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_tasks_assignment_employee ON tasks (assignment_id, assignee_employee_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_tasks_assignment_project ON tasks (assignment_id, project_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_tasks_allocation ON tasks (scope_item_id, assignment_id);

-- ─── Версии результата (D3) ───────────────────────────────────────────────────
CREATE TABLE task_submissions (
  id uuid NOT NULL,
  task_id uuid NOT NULL,
  seq_no integer NOT NULL,
  employee_id uuid NOT NULL,
  submitted_by_id uuid NOT NULL,
  submitted_at timestamptz(3) NOT NULL,
  result varchar(4000),
  links varchar(1000)[] DEFAULT ARRAY[]::varchar(1000)[],
  quantity decimal(14,3) NOT NULL,
  CONSTRAINT task_submissions_pkey PRIMARY KEY (id),
  CONSTRAINT fk_task_submissions_task FOREIGN KEY (task_id)
    REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_task_submissions_employee FOREIGN KEY (employee_id)
    REFERENCES employees(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_task_submissions_actor FOREIGN KEY (submitted_by_id)
    REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_task_submissions_seq CHECK (seq_no > 0),
  CONSTRAINT ck_task_submissions_quantity CHECK (quantity >= 0),
  CONSTRAINT ck_task_submissions_result CHECK (result IS NULL OR btrim(result) <> ''),
  CONSTRAINT ck_task_submissions_links
    CHECK (links IS NOT NULL AND cardinality(links) <= 20 AND array_position(links, NULL) IS NULL)
);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_task_submissions_sequence ON task_submissions (task_id, seq_no);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_task_submissions_id_task ON task_submissions (id, task_id);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_submissions_employee ON task_submissions (employee_id);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_submissions_actor ON task_submissions (submitted_by_id);

-- Сданные до версий задачи получают версию 1. Автор и время — из истории перехода на
-- проверку; количество — принятый объём, иначе план. Текст явно говорит, что результат
-- тогда не записывался, а не выдумывает его.
INSERT INTO task_submissions (id, task_id, seq_no, employee_id, submitted_by_id, submitted_at, result, links, quantity)
SELECT gen_random_uuid(), t.id, 1, t.assignee_employee_id, h.changed_by_id, h.changed_at,
  'Перенесено миграцией: до версий результата сдача не записывалась',
  ARRAY[]::varchar(1000)[],
  COALESCE(acc.accepted_volume, CASE WHEN t.work_unit_id IS NULL THEN 0 ELSE t.planned_volume END, 0)
FROM tasks t
JOIN LATERAL (
  SELECT hh.changed_by_id, hh.changed_at
  FROM task_status_history hh
  WHERE hh.task_id = t.id AND hh.to_status = 'ON_REVIEW'
  ORDER BY hh.seq_no DESC
  LIMIT 1
) h ON TRUE
LEFT JOIN task_acceptances acc ON acc.task_id = t.id
WHERE t.status IN ('ON_REVIEW', 'REWORK', 'ACCEPTED');

CREATE TABLE task_submission_items (
  submission_id uuid NOT NULL,
  position integer NOT NULL,
  title varchar(300),
  link varchar(1000),
  duration_seconds integer,
  CONSTRAINT pk_task_submission_items PRIMARY KEY (submission_id, position),
  CONSTRAINT fk_task_submission_items_submission FOREIGN KEY (submission_id)
    REFERENCES task_submissions(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_task_submission_items_position CHECK (position > 0),
  CONSTRAINT ck_task_submission_items_duration CHECK (duration_seconds IS NULL OR duration_seconds > 0)
);

-- Файл задачи — документ с task_id; версия фиксирует только файлы своей задачи.
ALTER TABLE documents ADD COLUMN task_id uuid;
ALTER TABLE documents ADD CONSTRAINT fk_documents_task FOREIGN KEY (task_id)
  REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
ALTER TABLE documents VALIDATE CONSTRAINT fk_documents_task;
-- Индексы новой пустой колонки; таблица документов до запуска без реальных данных.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_documents_task ON documents (task_id);
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_documents_id_task ON documents (id, task_id);
-- Файл задачи привязан только к задаче: в документы сделки и проекта он не попадает.
-- Замена ограничения расширяет его, существующие строки остаются допустимыми.
-- squawk-ignore ban-drop-constraint
ALTER TABLE documents DROP CONSTRAINT ck_documents_binding;
ALTER TABLE documents ADD CONSTRAINT ck_documents_binding CHECK (
  (task_id IS NULL AND (num_nonnulls(client_id, project_id, contract_id, deal_id, contract_version_id) >= 1 OR type = 'TEMPLATE'))
  OR (task_id IS NOT NULL AND num_nonnulls(client_id, project_id, contract_id, deal_id, contract_version_id) = 0 AND type = 'TASK_FILE')
) NOT VALID;
ALTER TABLE documents VALIDATE CONSTRAINT ck_documents_binding;

CREATE TABLE task_submission_files (
  submission_id uuid NOT NULL,
  task_id uuid NOT NULL,
  document_id uuid NOT NULL,
  CONSTRAINT pk_task_submission_files PRIMARY KEY (submission_id, document_id),
  CONSTRAINT fk_task_submission_files_submission FOREIGN KEY (submission_id, task_id)
    REFERENCES task_submissions(id, task_id) ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT fk_task_submission_files_document FOREIGN KEY (document_id, task_id)
    REFERENCES documents(id, task_id) ON UPDATE NO ACTION ON DELETE RESTRICT
);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_submission_files_submission ON task_submission_files (submission_id, task_id);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_submission_files_document ON task_submission_files (document_id, task_id);

-- Возврат и сдача ссылаются на версию.
ALTER TABLE task_status_history ADD COLUMN submission_id uuid;
ALTER TABLE task_status_history ADD CONSTRAINT fk_task_history_submission
  FOREIGN KEY (submission_id, task_id) REFERENCES task_submissions(id, task_id)
  ON UPDATE NO ACTION ON DELETE RESTRICT NOT VALID;
ALTER TABLE task_status_history VALIDATE CONSTRAINT fk_task_history_submission;
-- Индекс новой пустой колонки; история до запуска без реальных данных.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_history_submission ON task_status_history (submission_id, task_id);

-- ─── Снимок приёмки: версия, назначение, условия оплаты (D4) ──────────────────
ALTER TABLE task_acceptances
  ADD COLUMN submission_id uuid,
  ADD COLUMN assignment_id uuid,
  ADD COLUMN payment_term_id uuid;

-- Приёмки неизменяемы; заполнить снимок можно только на время переноса.
ALTER TABLE task_acceptances DISABLE TRIGGER trg_task_acceptances_immutable;
UPDATE task_acceptances acc
SET submission_id = s.id, assignment_id = t.assignment_id, payment_term_id = a.payment_term_id
FROM tasks t
JOIN task_submissions s ON s.task_id = t.id
LEFT JOIN project_assignments a ON a.id = t.assignment_id
WHERE t.id = acc.task_id;
ALTER TABLE task_acceptances ENABLE TRIGGER trg_task_acceptances_immutable;

-- Каждая приёмка получила версию выше: CHECK позволяет SET NOT NULL без полного скана.
ALTER TABLE task_acceptances ADD CONSTRAINT ck_task_acceptances_submission
  CHECK (submission_id IS NOT NULL) NOT VALID;
ALTER TABLE task_acceptances VALIDATE CONSTRAINT ck_task_acceptances_submission;
-- Проверено ограничением выше в этой же транзакции.
-- squawk-ignore adding-not-nullable-field
ALTER TABLE task_acceptances ALTER COLUMN submission_id SET NOT NULL;
-- squawk-ignore ban-drop-constraint
ALTER TABLE task_acceptances DROP CONSTRAINT ck_task_acceptances_submission;

ALTER TABLE task_acceptances ADD CONSTRAINT fk_task_acceptances_submission
  FOREIGN KEY (submission_id, task_id) REFERENCES task_submissions(id, task_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE task_acceptances VALIDATE CONSTRAINT fk_task_acceptances_submission;
ALTER TABLE task_acceptances ADD CONSTRAINT fk_task_acceptances_assignment
  FOREIGN KEY (assignment_id, employee_id) REFERENCES project_assignments(id, employee_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE task_acceptances VALIDATE CONSTRAINT fk_task_acceptances_assignment;
ALTER TABLE task_acceptances ADD CONSTRAINT fk_task_acceptances_payment_term
  FOREIGN KEY (payment_term_id, employee_id) REFERENCES payment_terms(id, employee_id)
  ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE task_acceptances VALIDATE CONSTRAINT fk_task_acceptances_payment_term;

-- Индексы новых колонок; приёмки до запуска без реальных данных.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_task_acceptances_submission ON task_acceptances (submission_id, task_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_acceptances_assignment ON task_acceptances (assignment_id, employee_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_acceptances_payment_term ON task_acceptances (payment_term_id, employee_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_acceptances_allocation ON task_acceptances (scope_item_id, assignment_id);

-- ─── Комментарии (D6) ─────────────────────────────────────────────────────────
CREATE TABLE task_comments (
  id uuid NOT NULL,
  task_id uuid NOT NULL,
  author_id uuid NOT NULL,
  body varchar(4000) NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT task_comments_pkey PRIMARY KEY (id),
  CONSTRAINT fk_task_comments_task FOREIGN KEY (task_id)
    REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_task_comments_author FOREIGN KEY (author_id)
    REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT ck_task_comments_body CHECK (btrim(body) <> '')
);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_comments_task ON task_comments (task_id, created_at);
-- New empty table.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_task_comments_author ON task_comments (author_id);

-- ─── Жизненный цикл задачи ────────────────────────────────────────────────────
-- Добавлено: правка названия, описания, срока и плана у открытой задачи не на проверке;
-- REWORK → IN_PROGRESS; переназначение исполнителя с переходом в ASSIGNED (D6).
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
   (OLD.status IN ('IN_PROGRESS','ON_REVIEW','REWORK') AND NEW.status='CANCELLED')) THEN
   RAISE EXCEPTION 'Invalid task transition' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 RETURN NEW;
END $$;

-- ─── Приёмка подтверждает последнюю версию (D4) ───────────────────────────────
CREATE OR REPLACE FUNCTION protect_work_acceptance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t tasks; s task_submissions; pinned uuid;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Acceptance is immutable' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable'; END IF;
 SELECT * INTO t FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 SELECT * INTO s FROM task_submissions WHERE task_id=NEW.task_id ORDER BY seq_no DESC LIMIT 1;
 SELECT payment_term_id INTO pinned FROM project_assignments WHERE id=t.assignment_id;
 IF t.status<>'ACCEPTED' OR NEW.accepted_by_id IS DISTINCT FROM t.assigner_user_id OR NEW.employee_id IS DISTINCT FROM t.assignee_employee_id OR
    NEW.scope_item_id IS DISTINCT FROM t.scope_item_id OR NEW.project_period_id IS DISTINCT FROM t.project_period_id OR NEW.work_unit_id IS DISTINCT FROM t.work_unit_id OR
    NEW.accepted_at IS DISTINCT FROM t.accepted_at OR NEW.assignment_id IS DISTINCT FROM t.assignment_id OR
    NEW.submission_id IS DISTINCT FROM s.id OR NEW.accepted_volume IS DISTINCT FROM s.quantity OR
    NEW.payment_term_id IS DISTINCT FROM pinned THEN
   RAISE EXCEPTION 'Acceptance does not match task' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable';
 END IF;
 IF t.scope_item_id IS NOT NULL AND NEW.accepted_volume > t.planned_volume THEN
   RAISE EXCEPTION 'Accepted volume exceeds task plan' USING ERRCODE='23514',HINT='trg_task_acceptance_over_plan';
 END IF;
 RETURN NEW;
END $$;

-- ─── Версии результата только добавляются ────────────────────────────────────
CREATE FUNCTION protect_task_submission() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t tasks; last_seq integer;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Submission is immutable' USING ERRCODE='23514',HINT='trg_task_submissions_immutable'; END IF;
 SELECT * INTO t FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 SELECT COALESCE(max(seq_no),0) INTO last_seq FROM task_submissions WHERE task_id=NEW.task_id;
 IF t.status<>'ON_REVIEW' OR NEW.employee_id IS DISTINCT FROM t.assignee_employee_id OR NEW.seq_no<>last_seq+1 OR
    (t.work_unit_id IS NULL AND NEW.quantity<>0) OR (t.work_unit_id IS NOT NULL AND NEW.quantity<=0) THEN
   RAISE EXCEPTION 'Submission does not match task' USING ERRCODE='23514',HINT='trg_task_submissions_immutable';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_task_submissions_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_submissions
  FOR EACH ROW EXECUTE FUNCTION protect_task_submission();

-- Строки и файлы добавляются только к последней версии задачи на проверке.
CREATE FUNCTION protect_task_submission_part() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Submission is immutable' USING ERRCODE='23514',HINT='trg_task_submissions_immutable'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM task_submissions s JOIN tasks t ON t.id=s.task_id
   WHERE s.id=NEW.submission_id AND t.status='ON_REVIEW'
     AND s.seq_no=(SELECT max(seq_no) FROM task_submissions WHERE task_id=s.task_id)
 ) THEN
   RAISE EXCEPTION 'Submission is closed' USING ERRCODE='23514',HINT='trg_task_submissions_immutable';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_task_submission_items_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_submission_items
  FOR EACH ROW EXECUTE FUNCTION protect_task_submission_part();
CREATE TRIGGER trg_task_submission_files_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_submission_files
  FOR EACH ROW EXECUTE FUNCTION protect_task_submission_part();

-- Единица с длительностью: целое количество и по строке с секундами на каждую штуку.
CREATE FUNCTION check_task_submission_durations() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tracks boolean; filled integer;
BEGIN
 SELECT u.tracks_duration INTO tracks FROM tasks t JOIN work_units u ON u.id=t.work_unit_id WHERE t.id=NEW.task_id;
 IF NOT COALESCE(tracks,false) THEN RETURN NULL; END IF;
 SELECT count(*) INTO filled FROM task_submission_items WHERE submission_id=NEW.id AND duration_seconds IS NOT NULL;
 IF NEW.quantity<>trunc(NEW.quantity) OR filled<>NEW.quantity
    OR EXISTS (SELECT 1 FROM task_submission_items WHERE submission_id=NEW.id AND duration_seconds IS NULL) THEN
   RAISE EXCEPTION 'Each unit requires duration' USING ERRCODE='23514',HINT='trg_task_submission_durations';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_task_submission_durations AFTER INSERT ON task_submissions
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_submission_durations();

-- ─── Комментарии только добавляются ──────────────────────────────────────────
CREATE FUNCTION protect_task_comment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Task comment is immutable' USING ERRCODE='23514',HINT='trg_task_comments_immutable';
END $$;
CREATE TRIGGER trg_task_comments_immutable BEFORE UPDATE OR DELETE ON task_comments
  FOR EACH ROW EXECUTE FUNCTION protect_task_comment();

-- ─── Объём без двойного учёта (D2) ────────────────────────────────────────────
-- Принятое и резерв незакрытых задач не больше персонального плана назначения и
-- договорного плана позиции. Повторяет проверку приложения под блокировкой проекта:
-- ловит ошибку кода, а не гонку. Колонки scope_item_id и assignment_id есть у всех
-- трёх таблиц, поэтому функция общая.
CREATE FUNCTION task_volume_committed(item uuid, asg uuid) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT
    COALESCE((SELECT sum(accepted_volume) FROM task_acceptances
              WHERE scope_item_id=item AND (asg IS NULL OR assignment_id=asg)), 0)
  + COALESCE((SELECT sum(planned_volume) FROM tasks
              WHERE scope_item_id=item AND (asg IS NULL OR assignment_id=asg)
                AND status IN ('ASSIGNED','IN_PROGRESS','ON_REVIEW','REWORK') AND deleted_at IS NULL), 0)
$$;

CREATE FUNCTION check_task_volume_limits() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE allocated numeric; planned numeric;
BEGIN
 IF NEW.scope_item_id IS NULL OR NEW.assignment_id IS NULL THEN RETURN NULL; END IF;
 SELECT planned_volume INTO allocated FROM project_scope_item_assignments
   WHERE scope_item_id=NEW.scope_item_id AND assignment_id=NEW.assignment_id;
 IF task_volume_committed(NEW.scope_item_id, NEW.assignment_id) > COALESCE(allocated, 0) THEN
   RAISE EXCEPTION 'Committed volume exceeds allocation' USING ERRCODE='23514',HINT='trg_task_volume_allocation';
 END IF;
 SELECT planned_volume INTO planned FROM project_scope_items WHERE id=NEW.scope_item_id;
 IF task_volume_committed(NEW.scope_item_id, NULL) > COALESCE(planned, 0) THEN
   RAISE EXCEPTION 'Committed volume exceeds contract plan' USING ERRCODE='23514',HINT='trg_task_volume_contract';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_task_volume_limits AFTER INSERT OR UPDATE ON tasks
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_volume_limits();
CREATE CONSTRAINT TRIGGER trg_task_acceptance_volume_limits AFTER INSERT ON task_acceptances
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_volume_limits();
CREATE CONSTRAINT TRIGGER trg_scope_allocation_volume_limits AFTER INSERT OR UPDATE ON project_scope_item_assignments
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_task_volume_limits();
