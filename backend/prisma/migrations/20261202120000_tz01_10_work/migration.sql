BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
-- CreateEnum
CREATE TYPE "TaskType" AS ENUM ('GENERAL', 'PROLONGATION_REPORT', 'PROLONGATION_CALL', 'STRATEGY_SESSION');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'ON_REVIEW', 'REWORK', 'ACCEPTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('MEETING', 'CALL', 'STRATEGY_SESSION', 'REPORT_CALL', 'OTHER');

-- CreateEnum
CREATE TYPE "EventStatus" AS ENUM ('PLANNED', 'CONFIRMED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChannelProvider" AS ENUM ('TELEGRAM', 'WHATSAPP', 'OTHER');

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "description" VARCHAR(4000),
    "type" "TaskType" NOT NULL DEFAULT 'GENERAL',
    "status" "TaskStatus" NOT NULL DEFAULT 'ASSIGNED',
    "deal_id" UUID,
    "project_id" UUID,
    "project_period_id" UUID,
    "scope_item_id" UUID,
    "assigner_user_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "assignee_employee_id" UUID NOT NULL,
    "due_at" TIMESTAMPTZ(3),
    "planned_volume" DECIMAL(14,3),
    "work_unit_id" UUID,
    "submitted_at" TIMESTAMPTZ(3),
    "accepted_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" VARCHAR(2000),
    "deleted_at" TIMESTAMPTZ(3),
    "deleted_by_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_status_history" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "from_status" "TaskStatus",
    "to_status" "TaskStatus" NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "comment" VARCHAR(2000),

    CONSTRAINT "task_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "task_acceptances" (
    "id" UUID NOT NULL,
    "task_id" UUID NOT NULL,
    "accepted_by_id" UUID NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_volume" DECIMAL(14,3) NOT NULL,
    "work_unit_id" UUID,
    "scope_item_id" UUID,
    "employee_id" UUID NOT NULL,
    "project_period_id" UUID,
    "comment" VARCHAR(2000),

    CONSTRAINT "task_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "id" UUID NOT NULL,
    "type" "EventType" NOT NULL,
    "status" "EventStatus" NOT NULL DEFAULT 'PLANNED',
    "deal_id" UUID,
    "project_id" UUID,
    "client_id" UUID NOT NULL,
    "title" VARCHAR(300) NOT NULL,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3),
    "location_or_url" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "cancel_reason" VARCHAR(2000),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_participants" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "user_id" UUID,
    "employee_id" UUID,
    "contact_id" UUID,
    "client_id" UUID,

    CONSTRAINT "event_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communication_channels" (
    "id" UUID NOT NULL,
    "deal_id" UUID,
    "project_id" UUID,
    "provider" "ChannelProvider" NOT NULL,
    "external_id" VARCHAR(200),
    "url" VARCHAR(1000),
    "created_by_id" UUID NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "communication_channels_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ix_tasks_deal" ON "tasks"("deal_id");

-- CreateIndex
CREATE INDEX "ix_tasks_project" ON "tasks"("project_id");

-- CreateIndex
CREATE INDEX "ix_tasks_period_project" ON "tasks"("project_period_id", "project_id");

-- CreateIndex
CREATE INDEX "ix_tasks_scope_period" ON "tasks"("scope_item_id", "project_period_id");

-- CreateIndex
CREATE INDEX "ix_tasks_assigner" ON "tasks"("assigner_user_id");

-- CreateIndex
CREATE INDEX "ix_tasks_created_by" ON "tasks"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_tasks_updated_by" ON "tasks"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_tasks_deleted_by" ON "tasks"("deleted_by_id");

-- CreateIndex
CREATE INDEX "ix_tasks_assignee_status_due" ON "tasks"("assignee_employee_id", "status", "due_at");

-- CreateIndex
CREATE INDEX "ix_tasks_work_unit" ON "tasks"("work_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_tasks_id_assignee" ON "tasks"("id", "assignee_employee_id");

-- CreateIndex
CREATE INDEX "ix_task_history_task" ON "task_status_history"("task_id", "id");

-- CreateIndex
CREATE INDEX "ix_task_history_actor" ON "task_status_history"("changed_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_task_acceptances_task" ON "task_acceptances"("task_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_actor" ON "task_acceptances"("accepted_by_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_unit" ON "task_acceptances"("work_unit_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_employee" ON "task_acceptances"("employee_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_scope_employee" ON "task_acceptances"("scope_item_id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_task_acceptances_period" ON "task_acceptances"("project_period_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_task_acceptances_task_employee" ON "task_acceptances"("task_id", "employee_id");

-- CreateIndex
CREATE INDEX "ix_events_approved_by" ON "events"("approved_by_id");

-- CreateIndex
CREATE INDEX "ix_events_project_client" ON "events"("project_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_events_deal_client" ON "events"("deal_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_events_client" ON "events"("client_id");

-- CreateIndex
CREATE INDEX "ix_events_created_by" ON "events"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_events_updated_by" ON "events"("updated_by_id");

-- CreateIndex
CREATE INDEX "ix_events_starts_at" ON "events"("starts_at", "id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_events_id_client" ON "events"("id", "client_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_event_client" ON "event_participants"("event_id", "client_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_user" ON "event_participants"("user_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_employee" ON "event_participants"("employee_id");

-- CreateIndex
CREATE INDEX "ix_event_participants_contact_client" ON "event_participants"("contact_id", "client_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_event_participants_user" ON "event_participants"("event_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_event_participants_employee" ON "event_participants"("event_id", "employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_event_participants_contact" ON "event_participants"("event_id", "contact_id");

-- CreateIndex
CREATE INDEX "ix_channels_created_by" ON "communication_channels"("created_by_id");

-- CreateIndex
CREATE INDEX "ix_channels_updated_by" ON "communication_channels"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_channels_project_provider" ON "communication_channels"("project_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "uq_channels_deal_provider" ON "communication_channels"("deal_id", "provider");

-- CreateIndex
-- До запуска рабочих данных нет (§8); единая транзакция сохраняет атомарность DDL.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_projects_id_client" ON "projects"("id", "client_id");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_deal" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_period_project" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_scope_item_period" FOREIGN KEY ("scope_item_id", "project_period_id") REFERENCES "project_scope_items"("id", "project_period_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_assigner" FOREIGN KEY ("assigner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_deleted_by" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_assignee" FOREIGN KEY ("assignee_employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "fk_tasks_work_unit" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "fk_task_history_task" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_status_history" ADD CONSTRAINT "fk_task_history_actor" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_task_employee" FOREIGN KEY ("task_id", "employee_id") REFERENCES "tasks"("id", "assignee_employee_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_actor" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_unit" FOREIGN KEY ("work_unit_id") REFERENCES "work_units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_scope" FOREIGN KEY ("scope_item_id") REFERENCES "project_scope_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "task_acceptances" ADD CONSTRAINT "fk_task_acceptances_period" FOREIGN KEY ("project_period_id") REFERENCES "project_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_approved_by" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_project_client" FOREIGN KEY ("project_id", "client_id") REFERENCES "projects"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_deal_client" FOREIGN KEY ("deal_id", "client_id") REFERENCES "deals"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_client" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "fk_events_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_event" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_event_client" FOREIGN KEY ("event_id", "client_id") REFERENCES "events"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_employee" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_participants" ADD CONSTRAINT "fk_event_participants_contact_client" FOREIGN KEY ("contact_id", "client_id") REFERENCES "client_contacts"("id", "client_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_deal" FOREIGN KEY ("deal_id") REFERENCES "deals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communication_channels" ADD CONSTRAINT "fk_channels_updated_by" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE task_status_history ADD COLUMN seq_no integer NOT NULL;
CREATE UNIQUE INDEX uq_task_history_sequence ON task_status_history(task_id,seq_no);

CREATE INDEX ix_events_ends_at ON events(ends_at);
ALTER TABLE tasks ADD CONSTRAINT ck_tasks_version CHECK (version>0);
ALTER TABLE events ADD CONSTRAINT ck_events_version CHECK (version>0);
ALTER TABLE communication_channels ADD CONSTRAINT ck_channels_version CHECK (version>0);

-- Цепочка привязки и история задач (§5.4 №13, 14, 17, 27).
ALTER TABLE tasks
 ADD CONSTRAINT ck_tasks_single_binding CHECK (num_nonnulls(deal_id,project_id)=1),
 ADD CONSTRAINT ck_tasks_binding_chain CHECK ((scope_item_id IS NULL OR project_period_id IS NOT NULL) AND (project_period_id IS NULL OR project_id IS NOT NULL)),
 ADD CONSTRAINT ck_tasks_volume CHECK (planned_volume IS NULL OR (planned_volume>0 AND work_unit_id IS NOT NULL)),
 ADD CONSTRAINT ck_tasks_cancel_reason CHECK ((status='CANCELLED' AND cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL AND btrim(cancel_reason)<>'') OR (status<>'CANCELLED' AND cancelled_at IS NULL AND cancel_reason IS NULL)),
 ADD CONSTRAINT ck_tasks_delete_only_assigned CHECK ((deleted_at IS NULL)=(deleted_by_id IS NULL) AND (deleted_at IS NULL OR status='ASSIGNED')),
 ADD CONSTRAINT ck_tasks_accepted CHECK ((status='ACCEPTED')=(accepted_at IS NOT NULL)),
 ADD CONSTRAINT ck_tasks_submitted CHECK (status NOT IN ('ON_REVIEW','REWORK','ACCEPTED') OR submitted_at IS NOT NULL);
ALTER TABLE task_status_history ADD CONSTRAINT ck_task_history_transition CHECK (from_status IS NULL OR from_status<>to_status);
ALTER TABLE task_acceptances ADD CONSTRAINT ck_task_acceptances_volume CHECK ((accepted_volume=0 AND work_unit_id IS NULL) OR (accepted_volume>0 AND work_unit_id IS NOT NULL));
ALTER TABLE events
 ADD CONSTRAINT ck_events_single_binding CHECK (num_nonnulls(deal_id,project_id)=1),
 ADD CONSTRAINT ck_events_dates CHECK (ends_at IS NULL OR ends_at>=starts_at),
 ADD CONSTRAINT ck_events_approval CHECK ((approved_by_id IS NULL)=(approved_at IS NULL) AND (status NOT IN ('CONFIRMED','COMPLETED') OR approved_at IS NOT NULL)),
 ADD CONSTRAINT ck_events_cancel_reason CHECK ((status='CANCELLED' AND cancel_reason IS NOT NULL AND btrim(cancel_reason)<>'') OR (status<>'CANCELLED' AND cancel_reason IS NULL));
ALTER TABLE event_participants
 ADD CONSTRAINT ck_event_participants_single_person CHECK (num_nonnulls(user_id,employee_id,contact_id)=1),
 ADD CONSTRAINT ck_event_participants_client CHECK ((contact_id IS NULL)=(client_id IS NULL));
ALTER TABLE communication_channels
 ADD CONSTRAINT ck_channels_single_binding CHECK (num_nonnulls(deal_id,project_id)=1),
 ADD CONSTRAINT ck_channels_address CHECK (coalesce(btrim(external_id),'')<>'' OR coalesce(btrim(url),'')<>''),
 ADD CONSTRAINT ck_channels_url CHECK (url IS NULL OR url ~ '^https://[^[:space:]]+$');

CREATE FUNCTION protect_work_task() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
   IF NEW.scope_item_id IS NOT NULL AND NEW.work_unit_id IS DISTINCT FROM (SELECT work_unit_id FROM project_scope_items WHERE id=NEW.scope_item_id) THEN
     RAISE EXCEPTION 'Task unit differs from scope' USING ERRCODE='23514',HINT='ck_tasks_scope_unit';
   END IF;
   IF NEW.status<>'ASSIGNED' THEN RAISE EXCEPTION 'New task must be assigned' USING ERRCODE='23514',HINT='trg_tasks_lifecycle'; END IF;
   RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-ARRAY['status','assigner_user_id','submitted_at','accepted_at','cancelled_at','cancel_reason','deleted_at','deleted_by_id','version','updated_at','updated_by_id']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['status','assigner_user_id','submitted_at','accepted_at','cancelled_at','cancel_reason','deleted_at','deleted_by_id','version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Task origin is immutable' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF (OLD.status IN ('ACCEPTED','CANCELLED') OR OLD.deleted_at IS NOT NULL) AND
    (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Task is closed' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 IF NEW.status<>OLD.status AND NOT (
   (OLD.status='ASSIGNED' AND NEW.status='IN_PROGRESS') OR
   (OLD.status IN ('IN_PROGRESS','REWORK') AND NEW.status='ON_REVIEW') OR
   (OLD.status='ON_REVIEW' AND NEW.status IN ('REWORK','ACCEPTED')) OR
   (OLD.status IN ('IN_PROGRESS','ON_REVIEW','REWORK') AND NEW.status='CANCELLED')) THEN
   RAISE EXCEPTION 'Invalid task transition' USING ERRCODE='23514',HINT='trg_tasks_lifecycle';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_tasks_lifecycle BEFORE INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION protect_work_task();

CREATE FUNCTION protect_work_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE current_status "TaskStatus";
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Task history is immutable' USING ERRCODE='23514',HINT='trg_task_history_immutable'; END IF;
 SELECT status INTO current_status FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 IF current_status IS DISTINCT FROM NEW.to_status THEN RAISE EXCEPTION 'History does not match task' USING ERRCODE='23514',HINT='trg_task_history_immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_task_history_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_status_history FOR EACH ROW EXECUTE FUNCTION protect_work_history();

CREATE FUNCTION protect_work_acceptance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE t tasks;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Acceptance is immutable' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable'; END IF;
 SELECT * INTO t FROM tasks WHERE id=NEW.task_id FOR UPDATE;
 IF t.status<>'ACCEPTED' OR NEW.accepted_by_id IS DISTINCT FROM t.assigner_user_id OR NEW.employee_id IS DISTINCT FROM t.assignee_employee_id OR
    NEW.scope_item_id IS DISTINCT FROM t.scope_item_id OR NEW.project_period_id IS DISTINCT FROM t.project_period_id OR NEW.work_unit_id IS DISTINCT FROM t.work_unit_id OR NEW.accepted_at IS DISTINCT FROM t.accepted_at THEN
   RAISE EXCEPTION 'Acceptance does not match task' USING ERRCODE='23514',HINT='trg_task_acceptances_immutable';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_task_acceptances_immutable BEFORE INSERT OR UPDATE OR DELETE ON task_acceptances FOR EACH ROW EXECUTE FUNCTION protect_work_acceptance();

-- Нельзя зафиксировать ACCEPTED без приёмки, но обе строки создаются одной транзакцией.
CREATE FUNCTION check_work_acceptance_exists() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF EXISTS (SELECT 1 FROM tasks WHERE id=NEW.id AND status='ACCEPTED') AND NOT EXISTS (SELECT 1 FROM task_acceptances WHERE task_id=NEW.id) THEN
   RAISE EXCEPTION 'Accepted task requires acceptance' USING ERRCODE='23514',HINT='trg_tasks_acceptance_required';
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER trg_tasks_acceptance_required AFTER INSERT OR UPDATE ON tasks DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_work_acceptance_exists();

CREATE FUNCTION protect_work_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.project_id,NEW.client_id,NEW.type,NEW.created_by_id,NEW.created_at) IS DISTINCT FROM (OLD.deal_id,OLD.project_id,OLD.client_id,OLD.type,OLD.created_by_id,OLD.created_at) THEN
   RAISE EXCEPTION 'Event origin is immutable' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 IF OLD.status IN ('COMPLETED','CANCELLED') AND (to_jsonb(NEW)-ARRAY['version','updated_at','updated_by_id']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['version','updated_at','updated_by_id']) THEN
   RAISE EXCEPTION 'Event is closed' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 IF (NEW.starts_at,NEW.ends_at,NEW.location_or_url) IS DISTINCT FROM (OLD.starts_at,OLD.ends_at,OLD.location_or_url) AND NEW.approved_at IS NOT NULL THEN
   RAISE EXCEPTION 'New date requires approval' USING ERRCODE='23514',HINT='trg_events_lifecycle';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_events_lifecycle BEFORE UPDATE ON events FOR EACH ROW EXECUTE FUNCTION protect_work_event();

CREATE FUNCTION protect_event_participants() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_id_to_check uuid;
BEGIN
 event_id_to_check=CASE WHEN TG_OP='DELETE' THEN OLD.event_id ELSE NEW.event_id END;
 PERFORM id FROM events WHERE id=event_id_to_check AND status NOT IN ('COMPLETED','CANCELLED') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Event is closed' USING ERRCODE='23514',HINT='trg_event_participants_open'; END IF;
 IF TG_OP='UPDATE' THEN RAISE EXCEPTION 'Replace participant with an audited remove and add' USING ERRCODE='23514',HINT='trg_event_participants_open'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_event_participants_open BEFORE INSERT OR UPDATE OR DELETE ON event_participants FOR EACH ROW EXECUTE FUNCTION protect_event_participants();

CREATE FUNCTION protect_channel_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.deal_id,NEW.project_id,NEW.provider,NEW.created_by_id,NEW.created_at) IS DISTINCT FROM (OLD.deal_id,OLD.project_id,OLD.provider,OLD.created_by_id,OLD.created_at) THEN
   RAISE EXCEPTION 'Channel origin is immutable' USING ERRCODE='23514',HINT='trg_channels_origin';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_channels_origin BEFORE UPDATE ON communication_channels FOR EACH ROW EXECUTE FUNCTION protect_channel_origin();

COMMIT;
