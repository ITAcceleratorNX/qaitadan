-- Начисления (ADR-29), уточнение FIN-3: сдельная строка за приёмку.
--  * блокер FX_RATE_MISSING: у валютных условий нет курса на дату приёмки;
--  * строка «Требует уточнения» в валюте может быть без курса;
--  * строка «Требует уточнения» может ссылаться на условия с другой единицей работы.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Порядок значений не важен: блокер хранится и сравнивается по коду.
-- squawk-ignore require-enum-value-ordering
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'FX_RATE_MISSING';

-- Таблица пуста до запуска (§8 плана); ограничение тут же проверяется заново.
-- squawk-ignore ban-drop-constraint
ALTER TABLE accruals DROP CONSTRAINT ck_accruals_fx_rate;
ALTER TABLE accruals ADD CONSTRAINT ck_accruals_fx_rate CHECK (
  (currency = 'KZT' AND fx_rate IS NULL AND fx_rate_date IS NULL)
  OR (currency <> 'KZT' AND fx_rate IS NOT NULL AND fx_rate > 0 AND fx_rate <> 'NaN'::numeric AND fx_rate_date IS NOT NULL)
  OR (currency <> 'KZT' AND status = 'NEEDS_REVIEW' AND fx_rate IS NULL AND fx_rate_date IS NULL)
) NOT VALID;
ALTER TABLE accruals VALIDATE CONSTRAINT ck_accruals_fx_rate;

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
  -- Строка «Требует уточнения» хранит несовпадающие условия: так виден блокер UNIT_MISMATCH.
  IF (NEW.kind='PER_UNIT' AND NEW.status<>'NEEDS_REVIEW' AND NEW.payment_term_id IS NOT NULL AND (NEW.payment_term_snapshot->>'workUnitId') IS DISTINCT FROM acceptance.work_unit_id::text) OR acceptance.id IS NULL OR (NEW.kind='PER_UNIT' AND (acceptance.work_unit_id IS NULL OR acceptance.accepted_volume<=0)) OR acceptance.employee_id<>NEW.employee_id OR parent_project IS DISTINCT FROM NEW.project_id OR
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

RESET statement_timeout;
RESET lock_timeout;
