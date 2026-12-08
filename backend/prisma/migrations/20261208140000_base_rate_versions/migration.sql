SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Keep the original card IDs, dates, project-role references and amounts. Add richer
-- scope/version metadata in place so saved references remain valid.
ALTER TABLE role_rate_cards
  ADD COLUMN specialization_id uuid,
  ADD COLUMN scheme "PaymentScheme" NOT NULL DEFAULT 'FIXED_PLUS_PER_PROJECT',
  ADD COLUMN work_unit_id uuid,
  ADD COLUMN reason varchar(1000),
  ADD COLUMN is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN version integer NOT NULL DEFAULT 1,
  ADD COLUMN created_by_id uuid;
UPDATE role_rate_cards r SET specialization_id = p.specialization_id
FROM project_roles p WHERE p.id = r.project_role_id;
UPDATE role_rate_cards SET reason = 'Миграция существующей базовой ставки';
ALTER TABLE role_rate_cards ADD CONSTRAINT ck_role_rate_cards_reason CHECK (reason IS NOT NULL AND length(btrim(reason)) > 0) NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT ck_role_rate_cards_reason;
ALTER TABLE role_rate_cards ALTER COLUMN reason SET NOT NULL;
-- Необязательная ссылка позволяет создавать новые записи по специализации напрямую.
-- До запуска backend переходит на nullable projectRoleId; старые ссылки и ID сохранены.
-- squawk-ignore ban-drop-not-null
ALTER TABLE role_rate_cards ALTER COLUMN project_role_id DROP NOT NULL;
-- Сумма отсутствует у схем без оклада и у ручной схемы.
-- Схема и API выкатываются вместе до запуска; существующие суммы не меняются.
-- squawk-ignore ban-drop-not-null
ALTER TABLE role_rate_cards ALTER COLUMN base_salary DROP NOT NULL;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM role_rate_cards WHERE planned_projects_per_person <> trunc(planned_projects_per_person)) THEN
    RAISE EXCEPTION 'planned_projects_per_person contains fractional values; preserve and reconcile them before migration';
  END IF;
END $$;
-- Таблица справочника мала; выше проверена целочисленность каждой записи.
-- Тип соответствует требованию целого планового числа проектов; потеря значения исключена проверкой выше.
-- squawk-ignore changing-column-type
ALTER TABLE role_rate_cards ALTER COLUMN planned_projects_per_person TYPE integer USING planned_projects_per_person::integer;
-- Отдельные схемы не распределяют оклад по числу проектов.
-- Старые значения сохраняются, новые строки валидируются по схеме.
-- squawk-ignore ban-drop-not-null
ALTER TABLE role_rate_cards ALTER COLUMN planned_projects_per_person DROP NOT NULL;
-- Сумма за проект не применяется схемам без проектной ставки.
-- Старые значения сохраняются, новые строки валидируются по схеме.
-- squawk-ignore ban-drop-not-null
ALTER TABLE role_rate_cards ALTER COLUMN rate_per_project DROP NOT NULL;

ALTER TABLE role_rate_cards ADD CONSTRAINT fk_role_rate_cards_specialization_id FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT fk_role_rate_cards_specialization_id;
ALTER TABLE role_rate_cards ADD CONSTRAINT fk_role_rate_cards_work_unit_id FOREIGN KEY (work_unit_id) REFERENCES work_units(id) ON UPDATE CASCADE ON DELETE RESTRICT NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT fk_role_rate_cards_work_unit_id;
ALTER TABLE role_rate_cards ADD CONSTRAINT fk_role_rate_cards_created_by_id FOREIGN KEY (created_by_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE SET NULL NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT fk_role_rate_cards_created_by_id;

ALTER TABLE role_rate_cards ADD CONSTRAINT ck_role_rate_cards_scope CHECK (num_nonnulls(specialization_id, project_role_id) >= 1) NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT ck_role_rate_cards_scope;
ALTER TABLE role_rate_cards ADD CONSTRAINT ck_role_rate_cards_amounts_non_negative_v2 CHECK ((base_salary IS NULL OR base_salary >= 0) AND (rate_per_project IS NULL OR rate_per_project >= 0) AND (scheme::text <> 'FIXED' OR (base_salary IS NOT NULL AND planned_projects_per_person IS NULL AND rate_per_project IS NULL AND work_unit_id IS NULL)) AND (scheme::text <> 'PER_PROJECT' OR (base_salary IS NULL AND planned_projects_per_person IS NULL AND rate_per_project IS NOT NULL AND work_unit_id IS NULL)) AND (scheme::text <> 'FIXED_PLUS_PER_PROJECT' OR (base_salary IS NOT NULL AND planned_projects_per_person > 0 AND rate_per_project IS NOT NULL AND work_unit_id IS NULL)) AND (scheme::text <> 'PER_UNIT' OR (base_salary IS NULL AND planned_projects_per_person IS NULL AND rate_per_project IS NULL AND work_unit_id IS NOT NULL)) AND (scheme::text <> 'MANUAL' OR (planned_projects_per_person IS NULL AND work_unit_id IS NULL))) NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT ck_role_rate_cards_amounts_non_negative_v2;
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE role_rate_cards DROP CONSTRAINT ck_role_rate_cards_amounts_non_negative;
-- squawk-ignore renaming-object
ALTER TABLE role_rate_cards RENAME CONSTRAINT ck_role_rate_cards_amounts_non_negative_v2 TO ck_role_rate_cards_amounts_non_negative;
COMMIT;
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE role_rate_cards DROP CONSTRAINT ck_role_rate_cards_planned_projects;
COMMIT;
ALTER TABLE role_rate_cards ADD CONSTRAINT ck_role_rate_cards_valid_period_v2 CHECK (valid_to IS NULL OR valid_from <= valid_to) NOT VALID;
ALTER TABLE role_rate_cards VALIDATE CONSTRAINT ck_role_rate_cards_valid_period_v2;
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE role_rate_cards DROP CONSTRAINT ck_role_rate_cards_valid_period;
-- squawk-ignore renaming-object
ALTER TABLE role_rate_cards RENAME CONSTRAINT ck_role_rate_cards_valid_period_v2 TO ck_role_rate_cards_valid_period;
COMMIT;

-- Serialize writes by scope in the service; this DB exclusion remains the final race guard.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE role_rate_cards DROP CONSTRAINT ex_role_rate_cards_no_overlap;
COMMIT;
ALTER TABLE role_rate_cards ADD CONSTRAINT ex_role_rate_cards_no_overlap_v2 EXCLUDE USING gist (
  (COALESCE(specialization_id, project_role_id)) WITH =,
  (COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
  daterange(valid_from, valid_to, '[]') WITH &&
);
BEGIN;
-- squawk-ignore renaming-object
ALTER TABLE role_rate_cards RENAME CONSTRAINT ex_role_rate_cards_no_overlap_v2 TO ex_role_rate_cards_no_overlap;
COMMIT;

CREATE TABLE role_rate_card_tiers (
  id uuid PRIMARY KEY,
  role_rate_card_id uuid NOT NULL,
  from_volume numeric(12,3) NOT NULL,
  to_volume numeric(12,3),
  from_inclusive boolean NOT NULL,
  to_inclusive boolean NOT NULL,
  rate numeric(14,2) NOT NULL,
  CONSTRAINT fk_role_rate_card_tiers_rate_card_id FOREIGN KEY (role_rate_card_id) REFERENCES role_rate_cards(id) ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT ck_role_rate_card_tiers_volume CHECK (from_volume >= 0 AND (to_volume IS NULL OR to_volume > from_volume)),
  CONSTRAINT ck_role_rate_card_tiers_rate CHECK (rate >= 0),
  CONSTRAINT ck_role_rate_card_tiers_infinite_end CHECK (to_volume IS NOT NULL OR to_inclusive = false)
);
ALTER TABLE role_rate_card_tiers ADD CONSTRAINT ex_role_rate_card_tiers_no_overlap EXCLUDE USING gist (
  role_rate_card_id WITH =,
  numrange(from_volume, to_volume, CASE WHEN from_inclusive THEN '[' ELSE '(' END || CASE WHEN to_inclusive THEN ']' ELSE ')' END) WITH &&
);

RESET statement_timeout;
RESET lock_timeout;
