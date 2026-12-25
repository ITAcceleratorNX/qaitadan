-- Виды и причины начислений Production (ADR-36). Отдельная миграция: новое значение перечисления
-- нельзя использовать в той же транзакции.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Порядок значений не важен: код хранится и сравнивается по имени.
-- squawk-ignore-file require-enum-value-ordering
ALTER TYPE "AccrualKind" ADD VALUE IF NOT EXISTS 'COMMISSION';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'TERM_NOT_SELECTED';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'TERM_AMBIGUOUS';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'RATE_BASIS_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'PAY_PERCENT_SOURCE_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'PAY_PERCENT_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'PLAN_IS_ZERO';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'PERCENT_UNITS_DIFFER';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'OVER_LIMIT_RULE_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'COMMISSION_BASE_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'COMMISSION_EVENT_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'COMMISSION_PROLONGATION_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'COMMISSION_BASE_NOT_CONFIRMED';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'SALARY_END_NOT_SET';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'ADJUSTMENT_SOURCE_LOST';
ALTER TYPE "AccrualBlocker" ADD VALUE IF NOT EXISTS 'NO_WORKING_DAYS';

RESET statement_timeout;
RESET lock_timeout;
