-- Правила оплаты в условиях сотрудника и в базовых ставках (ADR-35 п. 3).
SET lock_timeout = '5s';
SET statement_timeout = '60s';

CREATE TYPE "PaymentRateBasis" AS ENUM ('CONTRACT_PERIOD', 'MONTH');
CREATE TYPE "PayPercentSource" AS ENUM ('NOT_APPLIED', 'PLAN_COMPLETION', 'VOLUME_SHARE', 'MANUAL');
CREATE TYPE "OverLimitRule" AS ENUM ('CAP_AT_100', 'ACTUAL');
CREATE TYPE "CommissionBase" AS ENUM ('CONFIRMED_AMOUNT', 'CONTRACT_AMOUNT');
CREATE TYPE "CommissionEvent" AS ENUM ('CONTRACT_SIGNED', 'PROJECT_LAUNCHED', 'CLIENT_PAID');

ALTER TABLE payment_terms
  ADD COLUMN rate_basis "PaymentRateBasis",
  ADD COLUMN pay_percent_source "PayPercentSource",
  ADD COLUMN over_limit_rule "OverLimitRule",
  ADD COLUMN commission_percent numeric(7,4),
  ADD COLUMN commission_base "CommissionBase",
  ADD COLUMN commission_event "CommissionEvent",
  ADD COLUMN commission_on_prolongation boolean;

ALTER TABLE role_rate_cards
  ADD COLUMN tier_basis "PaymentTierBasis" NOT NULL DEFAULT 'VOLUME',
  ADD COLUMN rate_basis "PaymentRateBasis",
  ADD COLUMN pay_percent_source "PayPercentSource",
  ADD COLUMN over_limit_rule "OverLimitRule",
  ADD COLUMN commission_percent numeric(7,4),
  ADD COLUMN commission_base "CommissionBase",
  ADD COLUMN commission_event "CommissionEvent",
  ADD COLUMN commission_on_prolongation boolean;

-- Действующие ставки считаются так и сейчас: за договорный период, без процента.
UPDATE payment_terms SET rate_basis = 'CONTRACT_PERIOD', pay_percent_source = 'NOT_APPLIED'
  WHERE scheme IN ('PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'MANUAL');
UPDATE role_rate_cards SET rate_basis = 'CONTRACT_PERIOD', pay_percent_source = 'NOT_APPLIED'
  WHERE scheme IN ('PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'MANUAL');

BEGIN;
-- Прежние проверки не знают комиссию; новые действуют с той же транзакции.
-- squawk-ignore ban-drop-constraint
ALTER TABLE payment_terms DROP CONSTRAINT ck_payment_terms_scheme_fields;
-- squawk-ignore ban-drop-constraint
ALTER TABLE payment_terms DROP CONSTRAINT ex_payment_terms_variable_no_overlap;
ALTER TABLE payment_terms
  ADD CONSTRAINT ck_payment_terms_scheme_fields CHECK (
    CASE scheme
      WHEN 'FIXED' THEN fixed_amount IS NOT NULL
        AND num_nonnulls(per_project_amount, unit_rate, work_unit_id) = 0
      WHEN 'PER_PROJECT' THEN per_project_amount IS NOT NULL
        AND num_nonnulls(fixed_amount, unit_rate, work_unit_id) = 0
      WHEN 'FIXED_PLUS_PER_PROJECT' THEN num_nulls(fixed_amount, per_project_amount) = 0
        AND num_nonnulls(unit_rate, work_unit_id) = 0
      WHEN 'PER_UNIT' THEN work_unit_id IS NOT NULL
        AND num_nonnulls(fixed_amount, per_project_amount) = 0
      WHEN 'MANUAL' THEN comment IS NOT NULL
        AND num_nonnulls(per_project_amount, unit_rate, work_unit_id) = 0
      WHEN 'COMMISSION' THEN commission_percent IS NOT NULL
        AND num_nonnulls(fixed_amount, per_project_amount, unit_rate, work_unit_id) = 0
      ELSE false
    END
  ) NOT VALID,
  ADD CONSTRAINT ck_payment_terms_rate_rules CHECK (
    (scheme IN ('PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'MANUAL')
      OR num_nonnulls(rate_basis, pay_percent_source) = 0)
    AND (over_limit_rule IS NULL OR
      (pay_percent_source IS NOT NULL AND pay_percent_source <> 'NOT_APPLIED'))
  ) NOT VALID,
  ADD CONSTRAINT ck_payment_terms_commission CHECK (
    (scheme = 'COMMISSION' OR num_nonnulls(commission_percent, commission_base,
      commission_event, commission_on_prolongation) = 0)
    AND (commission_percent IS NULL OR commission_percent BETWEEN 0 AND 100)
  ) NOT VALID,
  -- squawk-ignore constraint-missing-not-valid
  ADD CONSTRAINT ex_payment_terms_variable_no_overlap EXCLUDE USING gist (
    employee_id WITH =,
    (CASE WHEN scheme = 'FIXED_PLUS_PER_PROJECT' THEN 'PER_PROJECT'::"PaymentScheme" ELSE scheme END) WITH =,
    (COALESCE(specialization_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (COALESCE(work_unit_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    daterange(valid_from, valid_to, '[]') WITH &&
  ) WHERE (assignment_id IS NULL AND scheme IN ('PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'PER_UNIT', 'MANUAL', 'COMMISSION'));

ALTER TABLE role_rate_cards
  ADD CONSTRAINT ck_role_rate_cards_rate_rules CHECK (
    (scheme IN ('PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'MANUAL')
      OR num_nonnulls(rate_basis, pay_percent_source) = 0)
    AND (over_limit_rule IS NULL OR
      (pay_percent_source IS NOT NULL AND pay_percent_source <> 'NOT_APPLIED'))
  ) NOT VALID,
  ADD CONSTRAINT ck_role_rate_cards_commission CHECK (
    (scheme = 'COMMISSION') = (commission_percent IS NOT NULL)
    AND (scheme <> 'COMMISSION' OR num_nonnulls(base_salary, rate_per_project,
      planned_projects_per_person, work_unit_id) = 0)
    AND (scheme = 'COMMISSION' OR num_nonnulls(commission_base, commission_event,
      commission_on_prolongation) = 0)
    AND (commission_percent IS NULL OR commission_percent BETWEEN 0 AND 100)
  ) NOT VALID,
  ADD CONSTRAINT ck_role_rate_cards_tier_basis CHECK (
    tier_basis = 'VOLUME' OR scheme = 'PER_UNIT'
  ) NOT VALID;
COMMIT;

ALTER TABLE payment_terms
  VALIDATE CONSTRAINT ck_payment_terms_scheme_fields,
  VALIDATE CONSTRAINT ck_payment_terms_rate_rules,
  VALIDATE CONSTRAINT ck_payment_terms_commission;
ALTER TABLE role_rate_cards
  VALIDATE CONSTRAINT ck_role_rate_cards_rate_rules,
  VALIDATE CONSTRAINT ck_role_rate_cards_commission,
  VALIDATE CONSTRAINT ck_role_rate_cards_tier_basis;

RESET statement_timeout;
RESET lock_timeout;
