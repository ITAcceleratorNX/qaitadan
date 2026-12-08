SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- A previous active profile may be closed when it is superseded. Its financial
-- values, author and approval remain immutable and available for date selection.
CREATE OR REPLACE FUNCTION protect_financial_parameters() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' AND OLD.status<>'DRAFT' THEN
  RAISE EXCEPTION 'Financial parameters are immutable' USING ERRCODE='23514',HINT='trg_fin_params_locked';
 END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'DRAFT' AND
  (OLD.status<>'ACTIVE' OR NEW.status<>'ARCHIVED' OR
   NEW.effective_to IS NULL OR NEW.effective_to<OLD.effective_from OR
   (OLD.effective_to IS NOT NULL AND NEW.effective_to>OLD.effective_to) OR
   (to_jsonb(OLD)-'status'-'effective_to'-'version'-'updated_at') IS DISTINCT FROM
   (to_jsonb(NEW)-'status'-'effective_to'-'version'-'updated_at')) THEN
  RAISE EXCEPTION 'Financial parameters are immutable' USING ERRCODE='23514',HINT='trg_fin_params_locked';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

-- Financial/accounting roles can read the approved profile needed for finance
-- work. This grant does not grant accrual, compensation or parameter write rights.
INSERT INTO role_grants (role_id, resource, level, scope)
SELECT id, 'finance_parameters', 'READ', 'ALL'::"AccessScope"
FROM roles WHERE code IN ('FINANCIER', 'ACCOUNTANT') AND NOT is_system
ON CONFLICT (role_id, resource, scope) DO UPDATE SET level = EXCLUDED.level;
