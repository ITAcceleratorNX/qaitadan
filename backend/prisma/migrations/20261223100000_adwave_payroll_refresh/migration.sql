SET lock_timeout = '5s';
SET statement_timeout = '60s';
-- Все индексы и внешние ключи ставятся на таблицы, созданные этой миграцией (они пусты).
-- CHECK у adwave_employee_terms — на новую пустую колонку, таблица нигде не развёрнута.
-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid

-- ТЗ 2.5–2.6 AdWave: автоматический перерасчёт открытых месяцев и экономика проекта.

-- Хэш результата расчёта: повторное сохранение тех же данных пересчёта не запускает.
-- NULL — запуск создан до этой миграции.
ALTER TABLE "adwave_payroll_runs" ADD COLUMN "result_hash" VARCHAR(64);

-- Плановое число проектов из условий тимлида: база доли оклада в экономике проекта.
-- NULL — не согласовано: доля оклада не считается, экономика показывает причину.
ALTER TABLE "adwave_employee_terms" ADD COLUMN "planned_projects" INTEGER;
ALTER TABLE "adwave_employee_terms"
    ADD CONSTRAINT "ck_adwave_terms_planned_projects" CHECK ("planned_projects" BETWEEN 1 AND 1000);

-- WAITING — расчёта месяца ещё нет; PENDING — ждёт пересчёта; LOCKED — месяц утверждён или закрыт
CREATE TYPE "AdwaveRefreshState" AS ENUM ('WAITING', 'PENDING', 'SUCCEEDED', 'FAILED', 'LOCKED');

-- Одно задание на направление и месяц: частые правки объединяются номером редакции
CREATE TABLE "adwave_payroll_refreshes" (
    "id" UUID NOT NULL,
    "direction_id" UUID NOT NULL,
    "month" DATE NOT NULL,
    "state" "AdwaveRefreshState" NOT NULL,
    -- Последняя запрошенная и последняя обработанная редакция источников
    "requested_revision" INTEGER NOT NULL,
    "processed_revision" INTEGER NOT NULL DEFAULT 0,
    -- Хэш результата по последним данным: по нему отличается новая правка от повтора
    "target_hash" VARCHAR(64),
    "actor_id" UUID NOT NULL,
    "requested_at" TIMESTAMPTZ(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3),
    "error_code" VARCHAR(100),
    "run_id" UUID,
    "affected_employees" INTEGER,
    "succeeded_at" TIMESTAMPTZ(3),
    CONSTRAINT "adwave_payroll_refreshes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_refreshes_month" CHECK ("month" = date_trunc('month', "month")::date),
    CONSTRAINT "ck_adwave_refreshes_revisions" CHECK (
        "requested_revision" >= 1 AND "processed_revision" BETWEEN 0 AND "requested_revision" AND "attempts" >= 0),
    CONSTRAINT "ck_adwave_refreshes_failed" CHECK (("state" = 'FAILED') = ("error_code" IS NOT NULL))
);
CREATE UNIQUE INDEX "uq_adwave_refreshes_month" ON "adwave_payroll_refreshes"("direction_id", "month");
CREATE INDEX "ix_adwave_refreshes_state" ON "adwave_payroll_refreshes"("state", "next_attempt_at");
CREATE INDEX "ix_adwave_refreshes_actor" ON "adwave_payroll_refreshes"("actor_id");
CREATE INDEX "ix_adwave_refreshes_run" ON "adwave_payroll_refreshes"("run_id");
ALTER TABLE "adwave_payroll_refreshes"
    ADD CONSTRAINT "fk_adwave_refreshes_direction" FOREIGN KEY ("direction_id") REFERENCES "directions"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_refreshes_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_refreshes_run" FOREIGN KEY ("run_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Журнал причин: какая правка потребовала пересчёта. Сумм здесь нет.
CREATE TABLE "adwave_payroll_changes" (
    "id" UUID NOT NULL,
    "refresh_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,
    "source_type" VARCHAR(40) NOT NULL,
    "source_id" VARCHAR(100),
    "project_id" UUID,
    "version_before" INTEGER,
    "version_after" INTEGER,
    -- NULL — изменение нашла фоновая проверка (наступила дата, восстановлен пропуск)
    "actor_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL,
    -- Запуск, в котором изменение учтено
    "run_id" UUID,
    CONSTRAINT "adwave_payroll_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_adwave_changes_revision" CHECK ("revision" >= 1)
);
CREATE UNIQUE INDEX "uq_adwave_changes_revision" ON "adwave_payroll_changes"("refresh_id", "revision");
CREATE INDEX "ix_adwave_changes_project" ON "adwave_payroll_changes"("project_id");
CREATE INDEX "ix_adwave_changes_actor" ON "adwave_payroll_changes"("actor_id");
CREATE INDEX "ix_adwave_changes_run" ON "adwave_payroll_changes"("run_id");
ALTER TABLE "adwave_payroll_changes"
    ADD CONSTRAINT "fk_adwave_changes_refresh" FOREIGN KEY ("refresh_id") REFERENCES "adwave_payroll_refreshes"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_changes_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_changes_actor" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "fk_adwave_changes_run" FOREIGN KEY ("run_id") REFERENCES "adwave_payroll_runs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

RESET statement_timeout;
RESET lock_timeout;
