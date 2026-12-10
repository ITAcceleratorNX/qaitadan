SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Сдача за внешнего исполнителя без учётной записи (ADR-28, решение В5): версию вносит
-- постановщик, основание обязательно и хранится в самой версии рядом с автором.
ALTER TABLE task_submissions ADD COLUMN on_behalf_reason varchar(2000);
ALTER TABLE task_submissions ADD CONSTRAINT ck_task_submissions_on_behalf
  CHECK (on_behalf_reason IS NULL OR btrim(on_behalf_reason) <> '') NOT VALID;
ALTER TABLE task_submissions VALIDATE CONSTRAINT ck_task_submissions_on_behalf;
