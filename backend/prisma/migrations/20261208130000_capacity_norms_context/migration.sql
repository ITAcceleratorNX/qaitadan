SET lock_timeout = '5s';
SET statement_timeout = '60s';

CREATE TYPE "CapacityLevel" AS ENUM ('JUNIOR', 'MIDDLE', 'SENIOR');
CREATE TYPE "CapacityContext" AS ENUM ('EMPLOYEE', 'PROJECT');
CREATE TYPE "CapacityPeriodUnit" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR');
ALTER TYPE "CapacityMetric" ADD VALUE 'WORK_UNITS' BEFORE 'MAX_ACTIVE_PROJECTS';
ALTER TABLE capacity_norms
  ADD COLUMN specialization_id uuid,
  ADD COLUMN level "CapacityLevel",
  ADD COLUMN context "CapacityContext" NOT NULL DEFAULT 'EMPLOYEE',
  ADD COLUMN period_count integer,
  ADD COLUMN period_unit "CapacityPeriodUnit",
  ADD COLUMN min_value numeric(12,3),
  ADD COLUMN max_value numeric(12,3),
  ADD COLUMN comment varchar(2000),
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN version integer NOT NULL DEFAULT 1;
-- Неизвестное значение не равно нулю; прежние числа сохраняются.
-- squawk-ignore ban-drop-not-null
ALTER TABLE capacity_norms ALTER COLUMN value DROP NOT NULL;

-- Старое UNITS_PER_MONTH остаётся месячным; роль и все исходные ссылки сохраняются.
UPDATE capacity_norms SET period_count = 1, period_unit = 'MONTH' WHERE metric::text = 'UNITS_PER_MONTH';
UPDATE capacity_norms n SET specialization_id = r.specialization_id FROM project_roles r
WHERE n.project_role_id = r.id AND r.specialization_id IS NOT NULL;

ALTER TABLE capacity_norms ADD CONSTRAINT fk_capacity_norms_specialization
FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
ALTER TABLE capacity_norms VALIDATE CONSTRAINT fk_capacity_norms_specialization;

ALTER TABLE capacity_norms ADD CONSTRAINT ck_capacity_norms_subject_v2 CHECK (num_nonnulls(project_role_id, employee_id, specialization_id) >= 1) NOT VALID;
ALTER TABLE capacity_norms VALIDATE CONSTRAINT ck_capacity_norms_subject_v2;
-- Проверенное ограничение заменяет прежнее без ослабления гарантии.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE capacity_norms DROP CONSTRAINT ck_capacity_norms_subject;
-- squawk-ignore renaming-object
ALTER TABLE capacity_norms RENAME CONSTRAINT ck_capacity_norms_subject_v2 TO ck_capacity_norms_subject;
COMMIT;

ALTER TABLE capacity_norms ADD CONSTRAINT ck_capacity_norms_unit_v2 CHECK ((metric::text <> 'MAX_ACTIVE_PROJECTS' OR work_unit_id IS NULL) AND (metric::text <> 'UNITS_PER_MONTH' OR work_unit_id IS NOT NULL) AND (metric::text <> 'WORK_UNITS' OR num_nonnulls(value, min_value, max_value) = 0 OR work_unit_id IS NOT NULL)) NOT VALID;
ALTER TABLE capacity_norms VALIDATE CONSTRAINT ck_capacity_norms_unit_v2;
-- Проверенное ограничение заменяет прежнее без ослабления гарантии.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE capacity_norms DROP CONSTRAINT ck_capacity_norms_unit;
-- squawk-ignore renaming-object
ALTER TABLE capacity_norms RENAME CONSTRAINT ck_capacity_norms_unit_v2 TO ck_capacity_norms_unit;
COMMIT;

ALTER TABLE capacity_norms ADD CONSTRAINT ck_capacity_norms_value_v2 CHECK ((value IS NULL OR value > 0) AND (min_value IS NULL OR min_value > 0) AND (max_value IS NULL OR max_value > 0) AND (metric::text <> 'MAX_ACTIVE_PROJECTS' OR ((value IS NULL OR value = trunc(value)) AND (min_value IS NULL OR min_value = trunc(min_value)) AND (max_value IS NULL OR max_value = trunc(max_value))))) NOT VALID;
ALTER TABLE capacity_norms VALIDATE CONSTRAINT ck_capacity_norms_value_v2;
-- Проверенное ограничение заменяет прежнее без ослабления гарантии.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE capacity_norms DROP CONSTRAINT ck_capacity_norms_value;
-- squawk-ignore renaming-object
ALTER TABLE capacity_norms RENAME CONSTRAINT ck_capacity_norms_value_v2 TO ck_capacity_norms_value;
COMMIT;

ALTER TABLE capacity_norms ADD CONSTRAINT ck_capacity_norms_format CHECK ((value IS NOT NULL AND min_value IS NULL AND max_value IS NULL) OR (value IS NULL AND min_value IS NOT NULL AND max_value IS NOT NULL AND min_value <= max_value) OR (num_nonnulls(value, min_value, max_value) = 0 AND nullif(btrim(comment), '') IS NOT NULL)) NOT VALID;
ALTER TABLE capacity_norms VALIDATE CONSTRAINT ck_capacity_norms_format;

ALTER TABLE capacity_norms ADD CONSTRAINT ck_capacity_norms_context CHECK (context IN ('EMPLOYEE', 'PROJECT') AND (level IS NULL OR level IN ('JUNIOR', 'MIDDLE', 'SENIOR')) AND ((period_count IS NULL AND period_unit IS NULL) OR (period_count IS NOT NULL AND period_count > 0 AND period_unit IS NOT NULL AND period_unit IN ('DAY', 'WEEK', 'MONTH', 'YEAR'))) AND (metric::text <> 'UNITS_PER_MONTH' OR (period_count = 1 AND period_unit = 'MONTH')) AND (metric::text <> 'WORK_UNITS' OR context <> 'EMPLOYEE' OR num_nonnulls(value, min_value, max_value) = 0 OR period_count IS NOT NULL) AND version > 0) NOT VALID;
ALTER TABLE capacity_norms VALIDATE CONSTRAINT ck_capacity_norms_context;

-- Расширяем область версий, сохраняя запрет пересечения всех исторических периодов.
ALTER TABLE capacity_norms ADD CONSTRAINT ex_capacity_norms_no_overlap_v2 EXCLUDE USING gist (
(COALESCE(CASE WHEN specialization_id IS NULL THEN project_role_id ELSE NULL END, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
(COALESCE(employee_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
(COALESCE(specialization_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
(COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
(COALESCE(work_unit_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
(COALESCE(level, 'JUNIOR')) WITH =,
(level IS NULL) WITH =,
context WITH =,
(COALESCE(period_count, 0)) WITH =,
(COALESCE(period_unit, 'DAY')) WITH =,
metric WITH =,
daterange(valid_from, valid_to, '[]') WITH &&
);
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE capacity_norms DROP CONSTRAINT ex_capacity_norms_no_overlap;
-- squawk-ignore renaming-object
ALTER TABLE capacity_norms RENAME CONSTRAINT ex_capacity_norms_no_overlap_v2 TO ex_capacity_norms_no_overlap;
COMMIT;
RESET statement_timeout;
RESET lock_timeout;
