-- ТЗ №1, миграция 1 «enum_extensions» (§8.1 плана, PR-1): новые системные роли.
--
-- Отдельная миграция: новое значение enum нельзя использовать в той же транзакции,
-- в которой оно добавлено.

SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'CEO' AFTER 'ACCOUNTANT';
ALTER TYPE "Role" ADD VALUE 'SALES_HEAD' AFTER 'CEO';
ALTER TYPE "Role" ADD VALUE 'OPERATIONS_MARKETER' AFTER 'SALES_HEAD';
ALTER TYPE "Role" ADD VALUE 'PERFORMER' AFTER 'OPERATIONS_MARKETER';
ALTER TYPE "Role" ADD VALUE 'LAWYER' AFTER 'PERFORMER';
