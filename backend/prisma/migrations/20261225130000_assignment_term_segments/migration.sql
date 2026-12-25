-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid
-- Таблица новая: индексы создаются на пустой, до заполнения.
-- Отрезки условий внутри назначения (ADR-35 п. 4): новая ставка с 16-го не меняет часть до 15-го.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Хранится только начало: отрезок действует до начала следующего, поэтому разрыв и
-- пересечение невозможны. Пустые условия — «Не согласована» с этой даты.
CREATE TABLE "project_assignment_terms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assignment_id" UUID NOT NULL,
    "employee_id" UUID NOT NULL,
    "payment_term_id" UUID,
    "valid_from" DATE NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "project_assignment_terms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "fk_assignment_terms_assignment" FOREIGN KEY ("assignment_id", "employee_id") REFERENCES "project_assignments"("id", "employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_assignment_terms_payment_term" FOREIGN KEY ("payment_term_id", "employee_id") REFERENCES "payment_terms"("id", "employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION
);
CREATE UNIQUE INDEX "uq_assignment_terms_start" ON "project_assignment_terms"("assignment_id", "valid_from");
CREATE INDEX "ix_assignment_terms_assignment" ON "project_assignment_terms"("assignment_id", "employee_id");
CREATE INDEX "ix_assignment_terms_payment_term" ON "project_assignment_terms"("payment_term_id", "employee_id");

-- Действующие назначения: один отрезок с начала участия, суммы не меняются.
INSERT INTO "project_assignment_terms" ("assignment_id", "employee_id", "payment_term_id", "valid_from")
SELECT "id", "employee_id", "payment_term_id", "valid_from"
FROM "project_assignments" WHERE "payment_term_id" IS NOT NULL;

-- Отрезок начинается внутри участия и позже прежних; исправить можно только последний.
CREATE FUNCTION protect_assignment_terms() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner project_assignments; latest date;
BEGIN
 SELECT max(valid_from) INTO latest FROM project_assignment_terms WHERE assignment_id = NEW.assignment_id;
 IF TG_OP = 'UPDATE' THEN
  IF NEW.valid_from = OLD.valid_from AND NEW.assignment_id = OLD.assignment_id AND OLD.valid_from = latest THEN
   RETURN NEW;
  END IF;
 ELSE
  SELECT * INTO owner FROM project_assignments WHERE id = NEW.assignment_id;
  IF NEW.valid_from >= owner.valid_from AND (owner.valid_to IS NULL OR NEW.valid_from < owner.valid_to)
   AND (latest IS NULL OR NEW.valid_from > latest) THEN
   RETURN NEW;
  END IF;
 END IF;
 RAISE EXCEPTION 'Assignment terms order is broken' USING ERRCODE = '23514', HINT = 'trg_assignment_terms_order';
END $$;
CREATE TRIGGER "trg_assignment_terms_order" BEFORE INSERT OR UPDATE ON "project_assignment_terms"
 FOR EACH ROW EXECUTE FUNCTION protect_assignment_terms();

-- payment_term_id назначения всегда равен последнему отрезку. Кто меняет только его (создание
-- назначения, исправление ставки, прежний образ приложения), исправляет последний отрезок;
-- новый отрезок приложение добавляет до этого обновления.
CREATE FUNCTION sync_assignment_terms() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE latest project_assignment_terms;
BEGIN
 SELECT * INTO latest FROM project_assignment_terms WHERE assignment_id = NEW.id ORDER BY valid_from DESC LIMIT 1;
 IF latest.payment_term_id IS NOT DISTINCT FROM NEW.payment_term_id THEN RETURN NULL; END IF;
 IF latest.id IS NULL THEN
  INSERT INTO project_assignment_terms (assignment_id, employee_id, payment_term_id, valid_from)
  VALUES (NEW.id, NEW.employee_id, NEW.payment_term_id, NEW.valid_from);
 ELSE
  UPDATE project_assignment_terms SET payment_term_id = NEW.payment_term_id, updated_at = now() WHERE id = latest.id;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER "trg_assignments_terms_sync" AFTER INSERT OR UPDATE OF "payment_term_id" ON "project_assignments"
 FOR EACH ROW EXECUTE FUNCTION sync_assignment_terms();

-- Приёмка закрепляет условия на свою дату, а не последние: ставка с 16-го не относится к
-- работе, принятой 15-го. Остальные проверки прежние.
CREATE OR REPLACE FUNCTION protect_work_acceptance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t tasks; s task_submissions; pinned uuid;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Acceptance is immutable' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable'; END IF;
 SELECT * INTO t FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 SELECT * INTO s FROM task_submissions WHERE task_id=NEW.task_id ORDER BY seq_no DESC LIMIT 1;
 SELECT payment_term_id INTO pinned FROM project_assignment_terms
  WHERE assignment_id=t.assignment_id AND valid_from <= (NEW.accepted_at AT TIME ZONE 'Asia/Almaty')::date
  ORDER BY valid_from DESC LIMIT 1;
 IF t.status<>'ACCEPTED' OR NEW.accepted_by_id IS DISTINCT FROM t.assigner_user_id OR NEW.employee_id IS DISTINCT FROM t.assignee_employee_id OR
    NEW.scope_item_id IS DISTINCT FROM t.scope_item_id OR NEW.project_period_id IS DISTINCT FROM t.project_period_id OR NEW.work_unit_id IS DISTINCT FROM t.work_unit_id OR
    NEW.accepted_at IS DISTINCT FROM t.accepted_at OR NEW.assignment_id IS DISTINCT FROM t.assignment_id OR
    NEW.submission_id IS DISTINCT FROM s.id OR NEW.accepted_volume IS DISTINCT FROM s.quantity OR
    NEW.payment_term_id IS DISTINCT FROM pinned THEN
   RAISE EXCEPTION 'Acceptance does not match task' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable';
 END IF;
 IF t.scope_item_id IS NOT NULL AND NEW.accepted_volume > t.planned_volume THEN
   RAISE EXCEPTION 'Accepted volume exceeds task plan' USING ERRCODE='23514',HINT='trg_task_acceptance_over_plan';
 END IF;
 RETURN NEW;
END $$;

RESET statement_timeout;
RESET lock_timeout;
