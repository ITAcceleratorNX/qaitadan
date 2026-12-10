SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Жизненный цикл проекта (ADR-27, план проектов D2, D3, D7).
-- «Запуск» становится «Формированием команды»: переименование значения сохраняет строки.
-- squawk-ignore renaming-object
ALTER TYPE "ProjectStatus" RENAME VALUE 'LAUNCH' TO 'TEAM_FORMING';
-- Новое значение в этой миграции не используется: так ADD VALUE допустим внутри транзакции.
ALTER TYPE "ProjectStatus" ADD VALUE 'PREPARATION' BEFORE 'ACTIVE';

ALTER TABLE projects
  ADD COLUMN team_confirmed_at timestamptz(3),
  ADD COLUMN team_confirmed_by_id uuid,
  ADD COLUMN complexity_comment varchar(2000),
  ADD COLUMN complexity_assessed_at timestamptz(3),
  ADD COLUMN complexity_assessed_by_id uuid;

ALTER TABLE projects ADD CONSTRAINT fk_projects_team_confirmed_by_id
  FOREIGN KEY (team_confirmed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
ALTER TABLE projects VALIDATE CONSTRAINT fk_projects_team_confirmed_by_id;
ALTER TABLE projects ADD CONSTRAINT fk_projects_complexity_assessed_by_id
  FOREIGN KEY (complexity_assessed_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
ALTER TABLE projects VALIDATE CONSTRAINT fk_projects_complexity_assessed_by_id;

-- Утверждение состава: автор и время всегда вместе.
ALTER TABLE projects ADD CONSTRAINT ck_projects_team_confirmed
  CHECK ((team_confirmed_at IS NULL) = (team_confirmed_by_id IS NULL)) NOT VALID;
ALTER TABLE projects VALIDATE CONSTRAINT ck_projects_team_confirmed;
-- Оценка сложности: автор и время вместе; комментарий — только к выставленному уровню.
-- «Не определена» — уровень NULL.
ALTER TABLE projects ADD CONSTRAINT ck_projects_complexity_assessment
  CHECK (
    (complexity_assessed_at IS NULL) = (complexity_assessed_by_id IS NULL)
    AND (complexity_comment IS NULL OR complexity_level_id IS NOT NULL)
    AND (complexity_comment IS NULL OR btrim(complexity_comment) <> '')
  ) NOT VALID;
ALTER TABLE projects VALIDATE CONSTRAINT ck_projects_complexity_assessment;

-- Индексы внешних ключей; таблица до запуска пуста (§8 плана ТЗ №1).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_projects_team_confirmed_by_id ON projects(team_confirmed_by_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_projects_complexity_assessed_by_id ON projects(complexity_assessed_by_id);
