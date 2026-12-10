SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Состав проекта (ADR-27, план проектов D3 и D5):
-- причина замены и снятия, закреплённая версия условий оплаты.
ALTER TABLE project_assignments
  ADD COLUMN end_comment varchar(1000),
  ADD COLUMN payment_term_id uuid;

-- Замены до этой миграции причины не имели. Пишем это явно, а не выдумываем причину.
-- Триггер истории запрещает менять закрытые назначения, поэтому только на время
-- этого переноса он отключён (транзакция миграции, таблица до запуска пуста).
ALTER TABLE project_assignments DISABLE TRIGGER trg_assignments_history;
UPDATE project_assignments
SET end_comment = 'Причина не записана: замена до обязательной причины'
WHERE end_reason = 'REPLACED';
ALTER TABLE project_assignments ENABLE TRIGGER trg_assignments_history;

-- Причина — только у закрытого назначения и не пустая; у замены обязательна.
ALTER TABLE project_assignments ADD CONSTRAINT ck_assignments_end_comment
  CHECK (
    (end_comment IS NULL OR (end_reason IS NOT NULL AND btrim(end_comment) <> ''))
    AND (end_reason IS DISTINCT FROM 'REPLACED' OR end_comment IS NOT NULL)
  ) NOT VALID;
ALTER TABLE project_assignments VALIDATE CONSTRAINT ck_assignments_end_comment;

-- Условия того же сотрудника: составной ключ не даёт подставить чужие (uq_payment_terms_id_employee).
ALTER TABLE project_assignments ADD CONSTRAINT fk_assignments_payment_term_employee
  FOREIGN KEY (payment_term_id, employee_id) REFERENCES payment_terms(id, employee_id)
  ON UPDATE NO ACTION ON DELETE RESTRICT NOT VALID;
ALTER TABLE project_assignments VALIDATE CONSTRAINT fk_assignments_payment_term_employee;

-- Индекс внешнего ключа; таблица до запуска пуста (§8 плана ТЗ №1).
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX ix_assignments_payment_term_employee
  ON project_assignments (payment_term_id, employee_id);

-- История назначений неизменяема. Причина записывается только при закрытии,
-- условия оплаты меняются только у действующего назначения.
CREATE OR REPLACE FUNCTION protect_project_assignment_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target project_assignments; source_deal uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE='23514',HINT='trg_assignments_history'; END IF;
 IF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-ARRAY['valid_to','end_reason','end_comment','payment_term_id','replaced_by_assignment_id','version','updated_at']) IS DISTINCT FROM
      (to_jsonb(OLD)-ARRAY['valid_to','end_reason','end_comment','payment_term_id','replaced_by_assignment_id','version','updated_at'])
     OR (OLD.end_reason IS NOT NULL AND (NEW.end_reason IS DISTINCT FROM OLD.end_reason OR NEW.valid_to IS DISTINCT FROM OLD.valid_to))
     OR (OLD.replaced_by_assignment_id IS NOT NULL AND NEW.replaced_by_assignment_id IS DISTINCT FROM OLD.replaced_by_assignment_id)
     OR (NEW.valid_to IS DISTINCT FROM OLD.valid_to AND NEW.end_reason IS NULL)
     OR (NEW.end_comment IS DISTINCT FROM OLD.end_comment AND OLD.end_reason IS NOT NULL)
     OR (NEW.payment_term_id IS DISTINCT FROM OLD.payment_term_id AND OLD.end_reason IS NOT NULL)
   THEN RAISE EXCEPTION 'Assignment history is immutable' USING ERRCODE='23514',HINT='trg_assignments_history'; END IF;
 END IF;
 IF NEW.replaced_by_assignment_id IS NOT NULL THEN
   SELECT * INTO target FROM project_assignments WHERE id=NEW.replaced_by_assignment_id;
   IF target.project_id IS DISTINCT FROM NEW.project_id OR target.deal_id IS DISTINCT FROM NEW.deal_id THEN
     RAISE EXCEPTION 'Replacement is in another context' USING ERRCODE='23514',HINT='trg_assignments_history';
   END IF;
 END IF;
 IF TG_OP='INSERT' AND NEW.source_assignment_id IS NOT NULL THEN
   SELECT deal_id INTO source_deal FROM projects WHERE id=NEW.project_id;
   IF NOT EXISTS (SELECT 1 FROM project_assignments WHERE id=NEW.source_assignment_id AND stage='PRELIMINARY' AND deal_id=source_deal) THEN
     RAISE EXCEPTION 'Conversion is in another deal' USING ERRCODE='23514',HINT='trg_assignments_history';
   END IF;
 END IF;
 RETURN NEW;
END $$;
