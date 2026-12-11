SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Автоматические начисления (ADR-29, план финансов D2–D6): расчётный месяц, производственный
-- календарь, строка «Требует уточнения» без суммы, проектная ставка по назначению,
-- корректировка вместо сторно, тариф по длительности ролика. Статус «Выплачено» удалён.

-- ─── Предохранитель §8.2: удаляемые значения не используются ─────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM accruals WHERE status::text = 'PAID' OR kind::text = 'REVERSAL') THEN
    RAISE EXCEPTION 'Accruals with status PAID or kind REVERSAL exist; the transfer is not approved (ADR-29)';
  END IF;
END $$;

-- ─── Перечисления ─────────────────────────────────────────────────────────────
-- Ограничения и индексы с условиями по kind/status пересоздаются ниже: значения меняются.
BEGIN;
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT ck_accruals_salary_not_project;
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT ck_accruals_unit_acceptance;
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT ck_accruals_project_rate;
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT ck_accruals_approval;
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT ck_accruals_reversal;
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT accruals_reverses_accrual_id_fkey;
-- squawk-ignore require-concurrent-index-deletion
DROP INDEX uq_accruals_salary_month;
-- squawk-ignore require-concurrent-index-deletion
DROP INDEX uq_accruals_accepted_unit;
-- squawk-ignore require-concurrent-index-deletion
DROP INDEX uq_accruals_reversal;
-- Сторно заменено корректировкой (ADR-29 D6); колонка пуста — проверено предохранителем.
-- squawk-ignore ban-drop-column
ALTER TABLE accruals DROP COLUMN reverses_accrual_id;

-- squawk-ignore renaming-object
ALTER TYPE "AccrualKind" RENAME TO "AccrualKind_old";
CREATE TYPE "AccrualKind" AS ENUM ('SALARY', 'PROJECT_RATE', 'PER_UNIT', 'BONUS', 'MANUAL', 'ADJUSTMENT');
-- Таблица до запуска не содержит реальных данных (§8 плана ТЗ №1), перезапись мгновенная.
-- squawk-ignore changing-column-type
ALTER TABLE accruals ALTER COLUMN kind TYPE "AccrualKind" USING kind::text::"AccrualKind";
-- squawk-ignore ban-drop-type
DROP TYPE "AccrualKind_old";

-- squawk-ignore renaming-object
ALTER TYPE "AccrualStatus" RENAME TO "AccrualStatus_old";
CREATE TYPE "AccrualStatus" AS ENUM ('DRAFT', 'NEEDS_REVIEW', 'APPROVED', 'CANCELLED');
-- Значение по умолчанию возвращается сразу после смены типа.
-- squawk-ignore ban-drop-default
ALTER TABLE accruals ALTER COLUMN status DROP DEFAULT;
-- squawk-ignore changing-column-type
ALTER TABLE accruals ALTER COLUMN status TYPE "AccrualStatus" USING status::text::"AccrualStatus";
ALTER TABLE accruals ALTER COLUMN status SET DEFAULT 'DRAFT';
-- squawk-ignore ban-drop-type
DROP TYPE "AccrualStatus_old";
COMMIT;

CREATE TYPE "AccrualBlocker" AS ENUM (
  'RATE_NOT_AGREED', 'RATE_CONFLICT', 'DURATION_MISSING', 'TIER_MISSING', 'UNIT_MISMATCH',
  'CALENDAR_NOT_CONFIRMED', 'START_DATE_MISSING', 'SALARY_PARTIAL_MONTH',
  'ASSIGNMENT_ENDS_IN_MONTH', 'TERMS_CHANGED_IN_MONTH'
);
CREATE TYPE "AccrualPeriodStatus" AS ENUM ('OPEN', 'CONFIRMED', 'CLOSED');
CREATE TYPE "PaymentTierBasis" AS ENUM ('VOLUME', 'ITEM_DURATION');

-- ─── Расчётный месяц (D4) ─────────────────────────────────────────────────────
CREATE TABLE accrual_periods (
  month date PRIMARY KEY,
  status "AccrualPeriodStatus" NOT NULL DEFAULT 'OPEN',
  confirmed_by_id uuid,
  confirmed_at timestamptz(3),
  closed_by_id uuid,
  closed_at timestamptz(3),
  reopen_reason varchar(1000),
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(3) NOT NULL,
  CONSTRAINT fk_accrual_periods_confirmed_by FOREIGN KEY (confirmed_by_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_accrual_periods_closed_by FOREIGN KEY (closed_by_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT ck_accrual_periods_month CHECK (extract(day FROM month) = 1),
  CONSTRAINT ck_accrual_periods_state CHECK (
    (status = 'OPEN' AND confirmed_by_id IS NULL AND confirmed_at IS NULL AND closed_by_id IS NULL AND closed_at IS NULL)
    OR (status = 'CONFIRMED' AND confirmed_by_id IS NOT NULL AND confirmed_at IS NOT NULL AND closed_by_id IS NULL AND closed_at IS NULL)
    OR (status = 'CLOSED' AND confirmed_by_id IS NOT NULL AND confirmed_at IS NOT NULL AND closed_by_id IS NOT NULL AND closed_at IS NOT NULL)
  ),
  CONSTRAINT ck_accrual_periods_reason CHECK (reopen_reason IS NULL OR btrim(reopen_reason) <> ''),
  CONSTRAINT ck_accrual_periods_version CHECK (version > 0)
);
-- Таблица создана этой миграцией и пуста.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accrual_periods_confirmed_by ON accrual_periods (confirmed_by_id);
-- Таблица создана этой миграцией и пуста.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accrual_periods_closed_by ON accrual_periods (closed_by_id);

-- Месяцы уже существующих начислений (до запуска их нет) — открытые периоды.
INSERT INTO accrual_periods (month, updated_at)
SELECT DISTINCT accrual_month, CURRENT_TIMESTAMP FROM accruals;

-- Жизненный цикл: OPEN → CONFIRMED → CLOSED, возврат CONFIRMED → OPEN с причиной.
-- Подтвердить можно, только когда в месяце нет черновиков и строк «Требует уточнения».
CREATE FUNCTION protect_accrual_period() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Accrual period deletion is forbidden' USING ERRCODE = '23514', HINT = 'trg_accrual_periods_lifecycle';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'OPEN' THEN
      RAISE EXCEPTION 'Accrual period starts open' USING ERRCODE = '23514', HINT = 'trg_accrual_periods_lifecycle';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.month <> OLD.month OR OLD.status = 'CLOSED'
     OR (OLD.status = 'OPEN' AND NEW.status NOT IN ('OPEN', 'CONFIRMED'))
     OR (OLD.status = 'CONFIRMED' AND NEW.status NOT IN ('OPEN', 'CLOSED'))
     OR (OLD.status = 'CONFIRMED' AND NEW.status = 'OPEN' AND NEW.reopen_reason IS NULL)
     OR (OLD.status = 'CONFIRMED' AND NEW.status = 'CLOSED' AND (NEW.confirmed_by_id, NEW.confirmed_at) IS DISTINCT FROM (OLD.confirmed_by_id, OLD.confirmed_at)) THEN
    RAISE EXCEPTION 'Accrual period transition is not allowed' USING ERRCODE = '23514', HINT = 'trg_accrual_periods_lifecycle';
  END IF;
  IF OLD.status = 'OPEN' AND NEW.status = 'CONFIRMED' AND EXISTS (
    SELECT 1 FROM accruals WHERE accrual_month = NEW.month AND status IN ('DRAFT', 'NEEDS_REVIEW')
  ) THEN
    RAISE EXCEPTION 'Accrual period has unapproved lines' USING ERRCODE = '23514', HINT = 'ck_accrual_periods_unapproved';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_accrual_periods_lifecycle BEFORE INSERT OR UPDATE OR DELETE ON accrual_periods
  FOR EACH ROW EXECUTE FUNCTION protect_accrual_period();

-- ─── Производственный календарь (D3) ──────────────────────────────────────────
CREATE TABLE work_calendar_days (
  day date PRIMARY KEY,
  is_working boolean NOT NULL,
  name varchar(200) NOT NULL,
  created_by_id uuid NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz(3) NOT NULL,
  CONSTRAINT fk_work_calendar_days_created_by FOREIGN KEY (created_by_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  -- Хранится только исключение: праздник в будний день или рабочий выходной
  CONSTRAINT ck_work_calendar_days_exception CHECK (is_working = (extract(isodow FROM day) > 5)),
  CONSTRAINT ck_work_calendar_days_name CHECK (btrim(name) <> '')
);
-- Таблица создана этой миграцией и пуста.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_work_calendar_days_created_by ON work_calendar_days (created_by_id);

CREATE TABLE work_calendar_months (
  month date PRIMARY KEY,
  working_days integer NOT NULL,
  confirmed_by_id uuid NOT NULL,
  confirmed_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_work_calendar_months_confirmed_by FOREIGN KEY (confirmed_by_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT ck_work_calendar_months_month CHECK (extract(day FROM month) = 1),
  CONSTRAINT ck_work_calendar_months_days CHECK (working_days BETWEEN 0 AND 31)
);
-- Таблица создана этой миграцией и пуста.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_work_calendar_months_confirmed_by ON work_calendar_months (confirmed_by_id);

-- Рабочие дни месяца: пн–пт, кроме исключений, плюс рабочие выходные.
CREATE FUNCTION work_calendar_working_days(target date) RETURNS integer LANGUAGE sql STABLE AS $$
  SELECT count(*)::integer
  FROM generate_series(date_trunc('month', target)::date,
                       (date_trunc('month', target) + interval '1 month - 1 day')::date,
                       interval '1 day') AS g(d)
  LEFT JOIN work_calendar_days w ON w.day = g.d::date
  WHERE COALESCE(w.is_working, extract(isodow FROM g.d) <= 5)
$$;

-- Месяц и его исключения меняются под одной advisory-блокировкой: подтверждение видит все дни.
CREATE FUNCTION protect_work_calendar() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target date;
BEGIN
  IF TG_TABLE_NAME = 'work_calendar_days' THEN
    FOREACH target IN ARRAY ARRAY[
      CASE WHEN TG_OP <> 'INSERT' THEN date_trunc('month', OLD.day)::date END,
      CASE WHEN TG_OP <> 'DELETE' THEN date_trunc('month', NEW.day)::date END
    ] LOOP
      CONTINUE WHEN target IS NULL;
      PERFORM pg_advisory_xact_lock(hashtext('work_calendar:' || target::text));
      IF EXISTS (SELECT 1 FROM work_calendar_months WHERE month = target) THEN
        RAISE EXCEPTION 'Calendar month is confirmed' USING ERRCODE = '23514', HINT = 'trg_work_calendar_days_locked';
      END IF;
    END LOOP;
  ELSIF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Confirmed calendar month is immutable' USING ERRCODE = '23514', HINT = 'trg_work_calendar_months_locked';
  ELSIF TG_OP = 'INSERT' THEN
    PERFORM pg_advisory_xact_lock(hashtext('work_calendar:' || NEW.month::text));
    IF NEW.working_days <> work_calendar_working_days(NEW.month) THEN
      RAISE EXCEPTION 'Working days do not match the calendar' USING ERRCODE = '23514', HINT = 'trg_work_calendar_months_locked';
    END IF;
  ELSE
    -- Снять подтверждение можно, пока расчётный месяц не подтверждён: строки хранят свой снимок.
    IF EXISTS (SELECT 1 FROM accrual_periods WHERE month = OLD.month AND status <> 'OPEN') THEN
      RAISE EXCEPTION 'Calendar month is used by a confirmed accrual period' USING ERRCODE = '23514', HINT = 'trg_work_calendar_months_locked';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER trg_work_calendar_days_locked BEFORE INSERT OR UPDATE OR DELETE ON work_calendar_days
  FOR EACH ROW EXECUTE FUNCTION protect_work_calendar();
CREATE TRIGGER trg_work_calendar_months_locked BEFORE INSERT OR UPDATE OR DELETE ON work_calendar_months
  FOR EACH ROW EXECUTE FUNCTION protect_work_calendar();

-- ─── Тариф по длительности ролика (D2) ────────────────────────────────────────
ALTER TABLE payment_terms ADD COLUMN tier_basis "PaymentTierBasis" NOT NULL DEFAULT 'VOLUME';
ALTER TABLE payment_terms ADD CONSTRAINT ck_payment_terms_tier_basis CHECK (
  tier_basis = 'VOLUME' OR (scheme = 'PER_UNIT' AND unit_rate IS NULL AND tier_unit_id IS NULL)
) NOT VALID;
ALTER TABLE payment_terms VALIDATE CONSTRAINT ck_payment_terms_tier_basis;

CREATE OR REPLACE FUNCTION validate_payment_term_tiers() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target_id uuid;
  term payment_terms;
  has_tiers boolean;
BEGIN
  IF TG_TABLE_NAME = 'payment_terms' THEN
    target_id := COALESCE(NEW.id, OLD.id);
  ELSIF TG_OP = 'DELETE' THEN
    target_id := OLD.payment_term_id;
  ELSE
    target_id := NEW.payment_term_id;
  END IF;

  SELECT * INTO term FROM payment_terms WHERE id = target_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  SELECT EXISTS(SELECT 1 FROM payment_term_tiers WHERE payment_term_id = target_id)
    INTO has_tiers;
  IF (term.tier_unit_id IS NOT NULL AND NOT has_tiers) OR
     (term.scheme = 'PER_UNIT' AND
      ((term.unit_rate IS NULL AND NOT has_tiers) OR
       (term.unit_rate IS NOT NULL AND has_tiers))) OR
     (term.scheme <> 'PER_UNIT' AND has_tiers) OR
     -- Длительность есть только у единицы, где её вводят при сдаче (ADR-28 В2)
     (term.tier_basis = 'ITEM_DURATION' AND (NOT has_tiers OR NOT EXISTS (
        SELECT 1 FROM work_units WHERE id = term.work_unit_id AND tracks_duration))) THEN
    RAISE EXCEPTION 'Payment term tiers do not match scheme'
      USING ERRCODE = '23514', HINT = 'ck_payment_terms_tiers_scheme';
  END IF;
  RETURN NULL;
END $$;
BEGIN;
-- Триггер пересоздаётся, чтобы реагировать и на смену основания диапазона.
DROP TRIGGER ck_payment_terms_tiers_scheme ON payment_terms;
CREATE CONSTRAINT TRIGGER ck_payment_terms_tiers_scheme
  AFTER INSERT OR UPDATE OF scheme, unit_rate, tier_unit_id, tier_basis, work_unit_id ON payment_terms
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_payment_term_tiers();
COMMIT;

-- ─── Начисления: расчёт, блокер, назначение, корректировка (D2–D6) ────────────
ALTER TABLE accruals
  ADD COLUMN assignment_id uuid,
  ADD COLUMN adjusts_accrual_id uuid,
  ADD COLUMN blocker_code "AccrualBlocker",
  ADD COLUMN quantity numeric(14, 3),
  ADD COLUMN unit_rate numeric(14, 2),
  ADD COLUMN factor numeric(12, 10),
  ADD COLUMN working_days integer,
  ADD COLUMN month_working_days integer,
  ADD COLUMN breakdown jsonb,
  ADD COLUMN formula_version varchar(50),
  ADD COLUMN basis_confirmed_by_id uuid,
  ADD COLUMN basis_confirmed_at timestamptz(3);
-- Строка «Требует уточнения» не имеет суммы: автоматического нуля нет (ТЗ финансов §4).
-- squawk-ignore ban-drop-not-null
ALTER TABLE accruals ALTER COLUMN amount DROP NOT NULL;
-- squawk-ignore ban-drop-not-null
ALTER TABLE accruals ALTER COLUMN amount_kzt DROP NOT NULL;

ALTER TABLE accruals ADD CONSTRAINT fk_accruals_period_month
  FOREIGN KEY (accrual_month) REFERENCES accrual_periods(month) ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE accruals VALIDATE CONSTRAINT fk_accruals_period_month;
ALTER TABLE accruals ADD CONSTRAINT fk_accruals_assignment_employee
  FOREIGN KEY (assignment_id, employee_id) REFERENCES project_assignments(id, employee_id) ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE accruals VALIDATE CONSTRAINT fk_accruals_assignment_employee;
ALTER TABLE accruals ADD CONSTRAINT fk_accruals_assignment_project
  FOREIGN KEY (assignment_id, project_id) REFERENCES project_assignments(id, project_id) ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE accruals VALIDATE CONSTRAINT fk_accruals_assignment_project;
ALTER TABLE accruals ADD CONSTRAINT fk_accruals_adjusts
  FOREIGN KEY (adjusts_accrual_id) REFERENCES accruals(id) ON DELETE RESTRICT ON UPDATE NO ACTION NOT VALID;
ALTER TABLE accruals VALIDATE CONSTRAINT fk_accruals_adjusts;
ALTER TABLE accruals ADD CONSTRAINT fk_accruals_basis_confirmed_by
  FOREIGN KEY (basis_confirmed_by_id) REFERENCES users(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;
ALTER TABLE accruals VALIDATE CONSTRAINT fk_accruals_basis_confirmed_by;

ALTER TABLE accruals
  ADD CONSTRAINT ck_accruals_salary_not_project CHECK (kind <> 'SALARY' OR (project_id IS NULL AND project_period_id IS NULL AND reporting_period_id IS NULL AND task_acceptance_id IS NULL AND assignment_id IS NULL)) NOT VALID,
  ADD CONSTRAINT ck_accruals_unit_acceptance CHECK (kind <> 'PER_UNIT' OR (task_acceptance_id IS NOT NULL AND project_id IS NOT NULL)) NOT VALID,
  ADD CONSTRAINT ck_accruals_project_rate CHECK (kind <> 'PROJECT_RATE' OR (project_id IS NOT NULL AND assignment_id IS NOT NULL)) NOT VALID,
  ADD CONSTRAINT ck_accruals_approval CHECK ((approved_by_id IS NULL) = (approved_at IS NULL) AND (status <> 'APPROVED' OR approved_at IS NOT NULL)) NOT VALID,
  ADD CONSTRAINT ck_accruals_adjustment CHECK (
    (kind = 'ADJUSTMENT' AND adjusts_accrual_id IS NOT NULL AND amount IS NOT NULL AND amount <> 0 AND comment IS NOT NULL AND btrim(comment) <> '')
    OR (kind <> 'ADJUSTMENT' AND adjusts_accrual_id IS NULL AND (amount IS NULL OR amount >= 0))
  ) NOT VALID,
  ADD CONSTRAINT ck_accruals_review CHECK (
    (amount IS NULL) = (amount_kzt IS NULL)
    AND (amount IS NOT NULL OR status IN ('NEEDS_REVIEW', 'CANCELLED'))
    AND (status <> 'NEEDS_REVIEW' OR (amount IS NULL AND blocker_code IS NOT NULL))
    AND (blocker_code IS NULL OR status IN ('NEEDS_REVIEW', 'CANCELLED'))
  ) NOT VALID,
  ADD CONSTRAINT ck_accruals_basis CHECK (
    (basis_confirmed_by_id IS NULL) = (basis_confirmed_at IS NULL)
    AND (basis_confirmed_at IS NULL OR kind = 'PROJECT_RATE')
    AND (kind <> 'PROJECT_RATE' OR status <> 'APPROVED' OR basis_confirmed_at IS NOT NULL)
  ) NOT VALID,
  ADD CONSTRAINT ck_accruals_calculation CHECK (
    (quantity IS NULL OR (quantity > 0 AND quantity <> 'NaN'::numeric))
    AND (unit_rate IS NULL OR (unit_rate >= 0 AND unit_rate <> 'NaN'::numeric))
    AND (factor IS NULL OR (factor >= 0 AND factor <= 1))
    AND ((working_days IS NULL) = (month_working_days IS NULL))
    AND (month_working_days IS NULL OR (month_working_days > 0 AND working_days BETWEEN 0 AND month_working_days))
    AND (formula_version IS NULL OR btrim(formula_version) <> '')
  ) NOT VALID;
ALTER TABLE accruals
  VALIDATE CONSTRAINT ck_accruals_salary_not_project,
  VALIDATE CONSTRAINT ck_accruals_unit_acceptance,
  VALIDATE CONSTRAINT ck_accruals_project_rate,
  VALIDATE CONSTRAINT ck_accruals_approval,
  VALIDATE CONSTRAINT ck_accruals_adjustment,
  VALIDATE CONSTRAINT ck_accruals_review,
  VALIDATE CONSTRAINT ck_accruals_basis,
  VALIDATE CONSTRAINT ck_accruals_calculation;

-- Одна строка на основание (ADR-29 D5): оклад — сотрудник и месяц, проектная ставка —
-- назначение и месяц, сдельная — приёмка. Отменённые строки не мешают.
-- Таблица до запуска не содержит реальных данных (§8 плана ТЗ №1).
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_accruals_salary_month ON accruals (employee_id, accrual_month) WHERE kind = 'SALARY' AND status <> 'CANCELLED';
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_accruals_accepted_unit ON accruals (task_acceptance_id) WHERE kind = 'PER_UNIT' AND status <> 'CANCELLED';
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX uq_accruals_assignment_month ON accruals (assignment_id, accrual_month) WHERE kind = 'PROJECT_RATE' AND status <> 'CANCELLED';
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accruals_assignment_employee ON accruals (assignment_id, employee_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accruals_assignment_project ON accruals (assignment_id, project_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accruals_adjusts ON accruals (adjusts_accrual_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accruals_month_status ON accruals (accrual_month, status);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_accruals_basis_confirmed_by ON accruals (basis_confirmed_by_id);

-- Неизменяемость и сверка основания. Утверждённая строка не меняется; строки месяца,
-- который подтверждён или закрыт, не добавляются и не меняются. Корректировка повторяет
-- основание исходной утверждённой строки, итог основания не становится отрицательным.
CREATE OR REPLACE FUNCTION protect_accrual() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE source accruals; acceptance task_acceptances; parent_project uuid; term payment_terms; period_status "AccrualPeriodStatus"; total numeric;
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'Accrual deletion is forbidden' USING ERRCODE='23514',HINT='trg_accruals_locked';
 END IF;
 SELECT status INTO period_status FROM accrual_periods WHERE month=NEW.accrual_month FOR SHARE;
 -- Месяца нет — строку отклонит fk_accruals_period_month.
 IF period_status <> 'OPEN' THEN
  RAISE EXCEPTION 'Accrual period is not open' USING ERRCODE='23514',HINT='trg_accruals_period_locked';
 END IF;
 IF TG_OP='UPDATE' THEN
  IF (OLD.idempotency_key,OLD.employee_id,OLD.kind,OLD.accrual_month,OLD.adjusts_accrual_id,OLD.created_by_id,OLD.created_at) IS DISTINCT FROM
     (NEW.idempotency_key,NEW.employee_id,NEW.kind,NEW.accrual_month,NEW.adjusts_accrual_id,NEW.created_by_id,NEW.created_at) OR
   OLD.status='APPROVED' OR (OLD.status='NEEDS_REVIEW' AND NEW.status='APPROVED') THEN
   RAISE EXCEPTION 'Accrual is immutable' USING ERRCODE='23514',HINT='trg_accruals_locked';
  END IF;
 END IF;
 IF NEW.payment_term_id IS NOT NULL AND (TG_OP='INSERT' OR NEW.payment_term_id IS DISTINCT FROM OLD.payment_term_id) THEN
  SELECT * INTO term FROM payment_terms WHERE id=NEW.payment_term_id FOR SHARE;
  IF term.id IS NULL OR term.employee_id<>NEW.employee_id OR term.currency<>NEW.currency OR
   (NEW.kind='SALARY' AND term.scheme NOT IN ('FIXED','FIXED_PLUS_PER_PROJECT')) OR
   (NEW.kind='PROJECT_RATE' AND term.scheme NOT IN ('PER_PROJECT','FIXED_PLUS_PER_PROJECT','MANUAL')) OR
   (NEW.kind='PER_UNIT' AND term.scheme<>'PER_UNIT') THEN
   RAISE EXCEPTION 'Payment terms do not match' USING ERRCODE='23514',HINT='ck_accruals_term_source';
  END IF;
  NEW.payment_term_snapshot:=jsonb_build_object('scheme',term.scheme,'fixedAmount',term.fixed_amount::text,'perProjectAmount',term.per_project_amount::text,'unitRate',term.unit_rate::text,'workUnitId',term.work_unit_id,'tierBasis',term.tier_basis,'plannedProjectsPerPerson',term.planned_projects_per_person,'currency',term.currency);
 END IF;
 IF TG_OP='UPDATE' AND NEW.payment_term_id IS NOT DISTINCT FROM OLD.payment_term_id THEN
  NEW.payment_term_snapshot:=OLD.payment_term_snapshot;
 END IF;
 IF NEW.payment_term_id IS NULL THEN NEW.payment_term_snapshot:=NULL; END IF;
 IF NEW.task_acceptance_id IS NOT NULL THEN
  SELECT * INTO acceptance FROM task_acceptances WHERE id=NEW.task_acceptance_id;
  SELECT project_id INTO parent_project FROM tasks WHERE id=acceptance.task_id;
  IF (NEW.kind='PER_UNIT' AND NEW.payment_term_id IS NOT NULL AND (NEW.payment_term_snapshot->>'workUnitId') IS DISTINCT FROM acceptance.work_unit_id::text) OR acceptance.id IS NULL OR (NEW.kind='PER_UNIT' AND (acceptance.work_unit_id IS NULL OR acceptance.accepted_volume<=0)) OR acceptance.employee_id<>NEW.employee_id OR parent_project IS DISTINCT FROM NEW.project_id OR
     acceptance.project_period_id IS DISTINCT FROM NEW.project_period_id THEN
   RAISE EXCEPTION 'Accrual acceptance does not match' USING ERRCODE='23514',HINT='ck_accruals_acceptance_source';
  END IF;
 END IF;
 IF NEW.kind='ADJUSTMENT' AND TG_OP='INSERT' THEN
  SELECT * INTO source FROM accruals WHERE id=NEW.adjusts_accrual_id FOR UPDATE;
  IF source.id IS NULL OR source.kind='ADJUSTMENT' OR source.status<>'APPROVED' OR
   (NEW.employee_id,NEW.project_id,NEW.project_period_id,NEW.reporting_period_id,NEW.payment_term_id,NEW.task_acceptance_id,NEW.assignment_id,NEW.currency,NEW.fx_rate,NEW.fx_rate_date)
   IS DISTINCT FROM (source.employee_id,source.project_id,source.project_period_id,source.reporting_period_id,source.payment_term_id,source.task_acceptance_id,source.assignment_id,source.currency,source.fx_rate,source.fx_rate_date) THEN
   RAISE EXCEPTION 'Adjustment must match the original accrual' USING ERRCODE='23514',HINT='ck_accruals_adjustment_source';
  END IF;
  SELECT source.amount + COALESCE(sum(amount),0) + NEW.amount INTO total
  FROM accruals WHERE adjusts_accrual_id=source.id AND status<>'CANCELLED';
  IF total<0 THEN
   RAISE EXCEPTION 'Adjusted accrual total is negative' USING ERRCODE='23514',HINT='ck_accruals_adjustment_source';
  END IF;
  NEW.payment_term_snapshot:=source.payment_term_snapshot;
 END IF;
 RETURN NEW;
END $$;

-- ─── Права ролей по умолчанию (ADR-29, В1, В2) ────────────────────────────────
-- Финансист считает черновики и ведёт календарь, бухгалтер календарь читает.
-- Подтверждение, закрытие и корректировки по умолчанию никому не выдаются (ТЗ финансов §7).
INSERT INTO role_grants (role_id, resource, level, scope)
SELECT r.id, g.resource, g.level, 'ALL'::"AccessScope"
FROM roles r
JOIN (VALUES
  ('FINANCIER', 'accrual_calculation', 'ALLOWED'),
  ('FINANCIER', 'work_calendar', 'WRITE'),
  ('ACCOUNTANT', 'work_calendar', 'READ')
) AS g(role_code, resource, level) ON g.role_code = r.code
WHERE NOT r.is_system
ON CONFLICT (role_id, resource, scope) DO NOTHING;

RESET statement_timeout;
RESET lock_timeout;
