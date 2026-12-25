-- squawk-ignore-file require-concurrent-index-creation, adding-foreign-key-constraint, constraint-missing-not-valid
-- Таблица новая и пустая: индексы и ограничения создаются мгновенно.
-- Процент для оплаты по назначению и договорному периоду (ADR-35 п. 5): версии только добавляются.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Пустой source — снова действует правило из условий оплаты. Общий project_id не даёт связать
-- назначение с периодом чужого проекта. Процент — в пунктах: 60 означает 60 %.
CREATE TABLE "assignment_pay_percents" (
    "id" UUID NOT NULL,
    "project_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "project_period_id" UUID NOT NULL,
    "version_no" INTEGER NOT NULL,
    "source" "PayPercentSource",
    "percent" DECIMAL(7,4),
    "reason" VARCHAR(1000) NOT NULL,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "assignment_pay_percents_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_assignment_percents_version" CHECK ("version_no" >= 1),
    CONSTRAINT "ck_assignment_percents_value" CHECK (
        ("source" IS NOT DISTINCT FROM 'MANUAL') = ("percent" IS NOT NULL)
        AND ("percent" IS NULL OR "percent" >= 0)
    ),
    CONSTRAINT "ck_assignment_percents_reason" CHECK (btrim("reason") <> ''),
    CONSTRAINT "fk_assignment_percents_assignment" FOREIGN KEY ("assignment_id", "project_id") REFERENCES "project_assignments"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_assignment_percents_period" FOREIGN KEY ("project_period_id", "project_id") REFERENCES "project_periods"("id", "project_id") ON DELETE RESTRICT ON UPDATE NO ACTION,
    CONSTRAINT "fk_assignment_percents_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "uq_assignment_percents_version_no" ON "assignment_pay_percents"("assignment_id", "project_period_id", "version_no");
CREATE INDEX "ix_assignment_percents_assignment" ON "assignment_pay_percents"("assignment_id", "project_id");
CREATE INDEX "ix_assignment_percents_period" ON "assignment_pay_percents"("project_period_id", "project_id");
CREATE INDEX "ix_assignment_percents_created_by" ON "assignment_pay_percents"("created_by_id");

RESET statement_timeout;
RESET lock_timeout;
