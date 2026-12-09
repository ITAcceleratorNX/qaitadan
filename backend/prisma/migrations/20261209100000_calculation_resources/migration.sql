SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- ТЗ «Калькулятор проекта»: плановая команда версии расчёта (КП вида CALCULATION).
-- Это расчётная потребность, а не назначение сотрудника. Ставки здесь не хранятся:
-- их снимок пишется в economics_fot_lines при фиксации версии.
CREATE TABLE "calculation_resources" (
    "id" UUID NOT NULL,
    "proposal_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "project_role_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "participates" BOOLEAN NOT NULL,
    "units" DECIMAL(12,3),
    "manual_amount" DECIMAL(14,2),

    CONSTRAINT "calculation_resources_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ck_calculation_resources_values" CHECK (
        "line_no" > 0 AND "quantity" BETWEEN 1 AND 100
        AND ("units" IS NULL OR ("units" > 0 AND "units" <> 'NaN'::numeric))
        AND ("manual_amount" IS NULL OR ("manual_amount" >= 0 AND "manual_amount" <> 'NaN'::numeric))
    ),
    CONSTRAINT "fk_calculation_resources_proposal_id" FOREIGN KEY ("proposal_id") REFERENCES "proposals"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fk_calculation_resources_project_role_id" FOREIGN KEY ("project_role_id") REFERENCES "project_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- Индекс новой пустой таблицы.
-- squawk-ignore require-concurrent-index-creation
CREATE UNIQUE INDEX "uq_calculation_resources_line" ON "calculation_resources"("proposal_id", "line_no");
-- Индекс новой пустой таблицы.
-- squawk-ignore require-concurrent-index-creation
CREATE INDEX "ix_calculation_resources_project_role_id" ON "calculation_resources"("project_role_id");

-- Состав зафиксированной версии неизменен: та же проверка, что у позиций КП.
CREATE TRIGGER "trg_calculation_resources_locked" BEFORE INSERT OR UPDATE OR DELETE ON "calculation_resources"
    FOR EACH ROW EXECUTE FUNCTION forbid_locked_proposal_item_change();
