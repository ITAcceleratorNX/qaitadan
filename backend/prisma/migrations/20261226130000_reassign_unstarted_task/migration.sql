-- squawk-ignore-file ban-drop-constraint, constraint-missing-not-valid
-- Замена исполнителя ещё не начатой задачи (ADR-28 п. 7): статус остаётся ASSIGNED, а история
-- хранит причину. Прежнее ограничение запрещало запись без смены статуса, и замена отклонялась.
-- Новое условие шире прежнего: существующие строки ему удовлетворяют.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

ALTER TABLE "task_status_history" DROP CONSTRAINT "ck_task_history_transition";
ALTER TABLE "task_status_history" ADD CONSTRAINT "ck_task_history_transition" CHECK (
    "from_status" IS NULL
    OR "from_status" <> "to_status"
    OR ("to_status" = 'ASSIGNED' AND "comment" IS NOT NULL)
);
