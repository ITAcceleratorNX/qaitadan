BEGIN;

SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE payment_terms
  ADD COLUMN specialization_id uuid,
  ADD COLUMN direction_id uuid,
  ADD COLUMN base_rate_card_id uuid,
  ADD COLUMN tier_unit_id uuid,
  ADD COLUMN planned_projects_per_person integer,
  ADD COLUMN reason varchar(1000) NOT NULL DEFAULT 'Условия перенесены из предыдущей схемы',
  ADD COLUMN version integer NOT NULL DEFAULT 1;

ALTER TABLE payment_terms
  ADD CONSTRAINT fk_payment_terms_specialization_id
    FOREIGN KEY (specialization_id) REFERENCES specializations(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID,
  ADD CONSTRAINT fk_payment_terms_direction_id
    FOREIGN KEY (direction_id) REFERENCES directions(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID,
  ADD CONSTRAINT fk_payment_terms_base_rate_card_id
    FOREIGN KEY (base_rate_card_id) REFERENCES role_rate_cards(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID,
  ADD CONSTRAINT fk_payment_terms_tier_unit_id
    FOREIGN KEY (tier_unit_id) REFERENCES work_units(id) ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- До первого запуска таблица мала. Индексы и новые правила ставим атомарно.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_payment_terms_specialization_id ON payment_terms(specialization_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_payment_terms_direction_id ON payment_terms(direction_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_payment_terms_tier_unit_id ON payment_terms(tier_unit_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_payment_terms_base_rate_card_id ON payment_terms(base_rate_card_id);
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_payment_terms_employee_scope_valid_from
  ON payment_terms(employee_id, specialization_id, direction_id, valid_from);

ALTER TABLE payment_term_tiers
  ADD COLUMN from_inclusive boolean NOT NULL DEFAULT true,
  ADD COLUMN to_inclusive boolean NOT NULL DEFAULT false;

ALTER TABLE payment_term_tiers
  ADD CONSTRAINT ck_payment_term_tiers_infinite_end
    CHECK (to_volume IS NOT NULL OR NOT to_inclusive) NOT VALID;

-- Новые ограничения действуют с той же транзакции, что снимает прежние.
-- squawk-ignore ban-drop-constraint
ALTER TABLE payment_terms DROP CONSTRAINT ex_payment_terms_base_no_overlap;
-- squawk-ignore ban-drop-constraint
ALTER TABLE payment_terms DROP CONSTRAINT ck_payment_terms_scheme_fields;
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
      ELSE false
    END
  ) NOT VALID,
  ADD CONSTRAINT ck_payment_terms_scope
    CHECK (scheme NOT IN ('FIXED', 'FIXED_PLUS_PER_PROJECT') OR
      (specialization_id IS NULL AND direction_id IS NULL)) NOT VALID,
  ADD CONSTRAINT ck_payment_terms_plan
    CHECK (planned_projects_per_person IS NULL OR
      (planned_projects_per_person > 0 AND fixed_amount IS NOT NULL
        AND scheme IN ('FIXED', 'FIXED_PLUS_PER_PROJECT'))) NOT VALID,
  ADD CONSTRAINT ck_payment_terms_reason
    CHECK (length(btrim(reason)) > 0) NOT VALID,
  ADD CONSTRAINT ck_payment_terms_version
    CHECK (version > 0) NOT VALID,
  ADD CONSTRAINT ex_payment_terms_salary_no_overlap EXCLUDE USING gist (
    employee_id WITH =,
    daterange(valid_from, valid_to, '[]') WITH &&
  ) WHERE (assignment_id IS NULL AND scheme IN ('FIXED', 'FIXED_PLUS_PER_PROJECT')),
  ADD CONSTRAINT ex_payment_terms_variable_no_overlap EXCLUDE USING gist (
    employee_id WITH =,
    (CASE WHEN scheme = 'FIXED_PLUS_PER_PROJECT' THEN 'PER_PROJECT'::"PaymentScheme" ELSE scheme END) WITH =,
    (COALESCE(specialization_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (COALESCE(direction_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    (COALESCE(work_unit_id, '00000000-0000-0000-0000-000000000000'::uuid)) WITH =,
    daterange(valid_from, valid_to, '[]') WITH &&
  ) WHERE (assignment_id IS NULL AND scheme IN ('PER_PROJECT', 'FIXED_PLUS_PER_PROJECT', 'PER_UNIT', 'MANUAL'));

ALTER TABLE payment_term_tiers
  ADD CONSTRAINT ex_payment_term_tiers_no_overlap EXCLUDE USING gist (
    payment_term_id WITH =,
    numrange(from_volume, to_volume,
      (CASE WHEN from_inclusive THEN '[' ELSE '(' END) ||
      (CASE WHEN to_inclusive THEN ']' ELSE ')' END)) WITH &&
  );

CREATE FUNCTION validate_payment_term_tiers() RETURNS trigger LANGUAGE plpgsql AS $$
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
     (term.scheme <> 'PER_UNIT' AND has_tiers) THEN
    RAISE EXCEPTION 'Payment term tiers do not match scheme'
      USING ERRCODE = '23514', HINT = 'ck_payment_terms_tiers_scheme';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER ck_payment_terms_tiers_scheme
  AFTER INSERT OR UPDATE OF scheme, unit_rate, tier_unit_id ON payment_terms
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_payment_term_tiers();
CREATE CONSTRAINT TRIGGER ck_payment_term_tiers_scheme
  AFTER INSERT OR UPDATE OR DELETE ON payment_term_tiers
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION validate_payment_term_tiers();

COMMIT;

ALTER TABLE payment_terms
  VALIDATE CONSTRAINT fk_payment_terms_specialization_id,
  VALIDATE CONSTRAINT fk_payment_terms_direction_id,
  VALIDATE CONSTRAINT fk_payment_terms_base_rate_card_id,
  VALIDATE CONSTRAINT fk_payment_terms_tier_unit_id,
  VALIDATE CONSTRAINT ck_payment_terms_scheme_fields,
  VALIDATE CONSTRAINT ck_payment_terms_scope,
  VALIDATE CONSTRAINT ck_payment_terms_plan,
  VALIDATE CONSTRAINT ck_payment_terms_reason,
  VALIDATE CONSTRAINT ck_payment_terms_version;
ALTER TABLE payment_term_tiers VALIDATE CONSTRAINT ck_payment_term_tiers_infinite_end;

RESET statement_timeout;
RESET lock_timeout;
