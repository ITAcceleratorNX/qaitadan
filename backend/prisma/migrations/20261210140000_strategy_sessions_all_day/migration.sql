SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Стратсессия — единственный системный пункт проекта (ADR-27, план проектов D8),
-- события на целый день (D9).
CREATE TYPE "StrategySessionStatus" AS ENUM ('REQUIRED', 'SCHEDULED', 'HELD');

-- Ссылка пункта на событие того же проекта.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_events_id_project ON events (id, project_id);
ALTER TABLE events ADD CONSTRAINT uq_events_id_project UNIQUE USING INDEX uq_events_id_project;

CREATE TABLE project_strategy_sessions (
  project_id uuid NOT NULL,
  status "StrategySessionStatus" NOT NULL DEFAULT 'REQUIRED',
  owner_user_id uuid NOT NULL,
  event_id uuid,
  task_id uuid,
  held_at timestamptz(3),
  held_by_id uuid,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(3) NOT NULL,
  CONSTRAINT pk_project_strategy_sessions PRIMARY KEY (project_id),
  CONSTRAINT uq_strategy_sessions_event UNIQUE (event_id),
  CONSTRAINT uq_strategy_sessions_task UNIQUE (task_id),
  CONSTRAINT fk_strategy_sessions_project FOREIGN KEY (project_id)
    REFERENCES projects(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_strategy_sessions_owner FOREIGN KEY (owner_user_id)
    REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_strategy_sessions_event_project FOREIGN KEY (event_id, project_id)
    REFERENCES events(id, project_id) ON UPDATE NO ACTION ON DELETE RESTRICT,
  CONSTRAINT fk_strategy_sessions_task FOREIGN KEY (task_id)
    REFERENCES tasks(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_strategy_sessions_held_by FOREIGN KEY (held_by_id)
    REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  -- «Требуется назначение» — события нет; «Проведена» — с автором и временем
  CONSTRAINT ck_strategy_sessions_state CHECK (
    ((status = 'REQUIRED') = (event_id IS NULL))
    AND ((status = 'HELD') = (held_at IS NOT NULL))
    AND ((held_at IS NULL) = (held_by_id IS NULL))
  ),
  CONSTRAINT ck_strategy_sessions_version CHECK (version > 0)
);
-- Таблица создана выше в этой же транзакции и пуста: индекс никого не блокирует.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_strategy_sessions_owner ON project_strategy_sessions (owner_user_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_strategy_sessions_held_by ON project_strategy_sessions (held_by_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_strategy_sessions_event_project ON project_strategy_sessions (event_id, project_id);

-- Пункт для проектов, где стратсессия обязательна и ответственный уже назначен.
-- Последнее неотменённое событие проекта становится событием пункта.
INSERT INTO project_strategy_sessions
  (project_id, status, owner_user_id, event_id, held_at, held_by_id, updated_at)
SELECT p.id,
  CASE WHEN e.id IS NULL THEN 'REQUIRED'
       WHEN e.status = 'COMPLETED' THEN 'HELD'
       ELSE 'SCHEDULED' END::"StrategySessionStatus",
  p.responsible_user_id,
  e.id,
  CASE WHEN e.status = 'COMPLETED' THEN e.updated_at END,
  CASE WHEN e.status = 'COMPLETED' THEN e.updated_by_id END,
  CURRENT_TIMESTAMP
FROM projects p
JOIN directions d ON d.id = p.direction_id AND d.requires_strategy_session
LEFT JOIN LATERAL (
  SELECT ev.id, ev.status, ev.updated_at, ev.updated_by_id
  FROM events ev
  WHERE ev.project_id = p.id AND ev.type = 'STRATEGY_SESSION' AND ev.status <> 'CANCELLED'
  ORDER BY ev.created_at DESC, ev.id DESC
  LIMIT 1
) e ON TRUE
WHERE p.responsible_user_id IS NOT NULL;

-- Событие на целый день: начало — полночь первого дня, конец — полночь после последнего.
ALTER TABLE events ADD COLUMN all_day boolean NOT NULL DEFAULT false;
ALTER TABLE events ADD CONSTRAINT ck_events_all_day
  CHECK (NOT all_day OR (ends_at IS NOT NULL AND ends_at > starts_at)) NOT VALID;
ALTER TABLE events VALIDATE CONSTRAINT ck_events_all_day;
