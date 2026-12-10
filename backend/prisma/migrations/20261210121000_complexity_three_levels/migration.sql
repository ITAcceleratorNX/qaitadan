SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Шкала сложности из трёх уровней (решение ПМ 10.12.2026, план проектов В3).
-- Предохранитель §8.2: удаляемые уровни 4–5 ни на что не ссылаются.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM projects p
    JOIN project_complexity_levels l ON l.id = p.complexity_level_id
    WHERE l.level > 3
  ) THEN
    RAISE EXCEPTION 'Projects reference complexity levels 4-5; reassign them before the migration';
  END IF;
END $$;

DELETE FROM project_complexity_levels WHERE level > 3;
UPDATE project_complexity_levels SET name = CASE level
    WHEN 1 THEN 'Низкая'
    WHEN 2 THEN 'Средняя'
    ELSE 'Высокая'
  END,
  updated_at = CURRENT_TIMESTAMP;

ALTER TABLE project_complexity_levels ADD CONSTRAINT ck_complexity_level_range_v2
  CHECK (level BETWEEN 1 AND 3) NOT VALID;
ALTER TABLE project_complexity_levels VALIDATE CONSTRAINT ck_complexity_level_range_v2;
-- Проверенное ограничение заменяет прежнее и сужает его.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE project_complexity_levels DROP CONSTRAINT ck_complexity_level_range;
-- squawk-ignore renaming-object
ALTER TABLE project_complexity_levels RENAME CONSTRAINT ck_complexity_level_range_v2 TO ck_complexity_level_range;
COMMIT;
