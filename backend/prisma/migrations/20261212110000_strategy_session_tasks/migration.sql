SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Стратсессия в задачнике (ADR-28 D8): у проекта одна системная задача стратсессии, её
-- ведут переходы пункта project_strategy_sessions. Связь — по проекту и типу задачи,
-- поэтому заготовка project_strategy_sessions.task_id больше не нужна.

-- Предохранитель §8.2: удаляемая колонка пуста
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM project_strategy_sessions WHERE task_id IS NOT NULL) THEN
    RAISE EXCEPTION 'project_strategy_sessions.task_id is not empty: migrate the link first';
  END IF;
END $$;
ALTER TABLE project_strategy_sessions DROP CONSTRAINT fk_strategy_sessions_task;
-- squawk-ignore ban-drop-column
ALTER TABLE project_strategy_sessions DROP COLUMN task_id;

-- Одна задача стратсессии на проект: руками её не создают, повторный сигнал не дублирует
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_tasks_strategy_session ON tasks (project_id) WHERE type = 'STRATEGY_SESSION';

-- Задачи для существующих пунктов в том же состоянии. Организатор без карточки
-- сотрудника задачи не получает: исполнитель задачи — карточка.
DO $$
DECLARE
  s record;
  t uuid;
  sub uuid;
BEGIN
  FOR s IN
    SELECT ss.project_id, ss.status, ss.owner_user_id, ss.held_at, ss.held_by_id,
           ss.created_at, e.id AS employee_id
    FROM project_strategy_sessions ss
    JOIN employees e ON e.user_id = ss.owner_user_id
    ORDER BY ss.project_id
  LOOP
    INSERT INTO tasks (id, title, type, project_id, assignee_employee_id, assigner_user_id,
      created_by_id, updated_by_id, created_at, updated_at)
    VALUES (gen_random_uuid(), 'Провести стратсессию', 'STRATEGY_SESSION', s.project_id,
      s.employee_id, s.owner_user_id, s.owner_user_id, s.owner_user_id, s.created_at, now())
    RETURNING id INTO t;
    INSERT INTO task_status_history (id, task_id, seq_no, from_status, to_status, changed_by_id, changed_at)
    VALUES (gen_random_uuid(), t, 1, NULL, 'ASSIGNED', s.owner_user_id, s.created_at);
    IF s.status IN ('SCHEDULED', 'HELD') THEN
      UPDATE tasks SET status = 'IN_PROGRESS' WHERE id = t;
      INSERT INTO task_status_history (id, task_id, seq_no, from_status, to_status, changed_by_id)
      VALUES (gen_random_uuid(), t, 2, 'ASSIGNED', 'IN_PROGRESS', s.owner_user_id);
    END IF;
    IF s.status = 'HELD' THEN
      UPDATE tasks SET status = 'ON_REVIEW', submitted_at = s.held_at WHERE id = t;
      INSERT INTO task_submissions (id, task_id, seq_no, employee_id, submitted_by_id, submitted_at, result, quantity)
      VALUES (gen_random_uuid(), t, 1, s.employee_id, COALESCE(s.held_by_id, s.owner_user_id), s.held_at,
        'Стратсессия проведена', 0)
      RETURNING id INTO sub;
      INSERT INTO task_status_history (id, task_id, seq_no, from_status, to_status, changed_by_id, changed_at, submission_id)
      VALUES (gen_random_uuid(), t, 3, 'IN_PROGRESS', 'ON_REVIEW', COALESCE(s.held_by_id, s.owner_user_id), s.held_at, sub);
      UPDATE tasks SET status = 'ACCEPTED', accepted_at = s.held_at WHERE id = t;
      INSERT INTO task_acceptances (id, task_id, submission_id, employee_id, accepted_by_id, accepted_at, accepted_volume)
      VALUES (gen_random_uuid(), t, sub, s.employee_id, s.owner_user_id, s.held_at, 0);
      INSERT INTO task_status_history (id, task_id, seq_no, from_status, to_status, changed_by_id, changed_at, submission_id)
      VALUES (gen_random_uuid(), t, 4, 'ON_REVIEW', 'ACCEPTED', s.owner_user_id, s.held_at, sub);
    END IF;
  END LOOP;
END $$;
