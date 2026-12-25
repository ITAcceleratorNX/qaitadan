-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid
-- Таблица новая и пустая: индексы и ограничения создаются мгновенно.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Правила зарплаты направления (ADR-35): версии с начала месяца, расчёт ссылается на версию.
CREATE TYPE "PayrollRuleStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE "PayrollCalendar" AS ENUM ('WEEKDAYS', 'PRODUCTION_CALENDAR');
CREATE TYPE "PartialMonthSalary" AS ENUM ('WORKING_DAYS', 'MANUAL');
CREATE TYPE "PercentCarryover" AS ENUM ('RECALCULATE', 'FIX_AT_CLOSE');
CREATE TYPE "ManualPercentNextPeriod" AS ENUM ('REENTER', 'CARRY_OVER');

CREATE TABLE "payroll_rule_sets" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "effective_month" DATE NOT NULL,
    "status" "PayrollRuleStatus" NOT NULL DEFAULT 'DRAFT',
    "period_rate_calendar" "PayrollCalendar" NOT NULL,
    "monthly_rate_calendar" "PayrollCalendar" NOT NULL,
    "salary_hire_month" "PartialMonthSalary" NOT NULL,
    "salary_dismissal_month" "PartialMonthSalary" NOT NULL,
    "salary_change_month" "PartialMonthSalary" NOT NULL,
    "percent_carryover" "PercentCarryover" NOT NULL,
    "manual_percent_next_period" "ManualPercentNextPeriod" NOT NULL,
    "statement_self_approval" BOOLEAN NOT NULL,
    "reason" VARCHAR(1000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "published_by_id" UUID,
    "published_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "payroll_rule_sets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_payroll_rules_month" CHECK (EXTRACT(DAY FROM "effective_month") = 1),
    CONSTRAINT "ck_payroll_rules_versions" CHECK ("version_no" >= 1 AND "version" >= 1),
    CONSTRAINT "ck_payroll_rules_reason" CHECK (btrim("reason") <> ''),
    CONSTRAINT "ck_payroll_rules_publication" CHECK (
        ("status" = 'DRAFT' AND "published_by_id" IS NULL AND "published_at" IS NULL)
        OR ("status" <> 'DRAFT' AND "published_by_id" IS NOT NULL AND "published_at" IS NOT NULL)
    ),
    CONSTRAINT "fk_payroll_rules_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_rules_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_payroll_rules_published_by" FOREIGN KEY ("published_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_payroll_rules_version_no" ON "payroll_rule_sets"("direction_id", "version_no");
-- Один черновик на направление: публикации идут по очереди.
CREATE UNIQUE INDEX "uq_payroll_rules_draft" ON "payroll_rule_sets"("direction_id") WHERE "status" = 'DRAFT';
-- Правило месяца однозначно: последняя опубликованная версия с началом не позже месяца.
CREATE UNIQUE INDEX "uq_payroll_rules_published_month" ON "payroll_rule_sets"("direction_id", "effective_month") WHERE "status" = 'PUBLISHED';
CREATE INDEX "ix_payroll_rules_created_by" ON "payroll_rule_sets"("created_by_id");
CREATE INDEX "ix_payroll_rules_published_by" ON "payroll_rule_sets"("published_by_id");

-- На опубликованную версию ссылается расчёт: меняется только статус при архивировании.
CREATE FUNCTION protect_payroll_rules() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."status" = 'DRAFT' THEN
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'UPDATE' AND OLD."status" = 'PUBLISHED' AND NEW."status" = 'ARCHIVED' AND
  (to_jsonb(OLD) - 'status' - 'version' - 'updated_at') = (to_jsonb(NEW) - 'status' - 'version' - 'updated_at') THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Published payroll rules are immutable' USING ERRCODE = '23514', HINT = 'trg_payroll_rules_locked';
END $$;
CREATE TRIGGER "trg_payroll_rules_locked" BEFORE UPDATE OR DELETE ON "payroll_rule_sets"
 FOR EACH ROW EXECUTE FUNCTION protect_payroll_rules();

RESET statement_timeout;
RESET lock_timeout;
