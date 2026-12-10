SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Frontend ТЗ №3 §7.1: история финансового профиля показывает основание версии.
-- Основание уже записано в журнал при создании профиля; переносим его оттуда.
-- Версии без записи в журнале остаются с NULL — интерфейс покажет «Не задано».
-- После переноса trg_fin_params_locked защищает основание утверждённой версии так же,
-- как суммы: менять его можно только в черновике.
ALTER TABLE "financial_parameter_sets" ADD COLUMN "reason" VARCHAR(1000);

-- Триггер запрещает менять утверждённые версии; перенос основания — не правка
-- профиля, поэтому на время UPDATE триггер выключается в этой же транзакции.
ALTER TABLE "financial_parameter_sets" DISABLE TRIGGER "trg_fin_params_locked";

UPDATE "financial_parameter_sets" AS fps
SET "reason" = created."reason"
FROM (
    SELECT DISTINCT ON ("entity_id") "entity_id", "reason"
    FROM "audit_log"
    WHERE "entity_type" = 'FinancialParameterSet'
      AND "action" = 'CREATE'
      AND "reason" IS NOT NULL
    ORDER BY "entity_id", "occurred_at"
) AS created
WHERE created."entity_id" = fps."id"::text;

ALTER TABLE "financial_parameter_sets" ENABLE TRIGGER "trg_fin_params_locked";
