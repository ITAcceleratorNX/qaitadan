-- Новые значения enum нельзя использовать в той же транзакции, поэтому миграция отдельная.
SET lock_timeout = '5s';
SET statement_timeout = '60s';

-- Комиссия менеджера продаж (ТЗ Production 3.1 §3).
ALTER TYPE "PaymentScheme" ADD VALUE 'COMMISSION' AFTER 'MANUAL';
-- Условие с процентом или месячной ставкой прежний расчёт месяца посчитал бы неверно.
ALTER TYPE "AccrualBlocker" ADD VALUE 'PRODUCTION_RUN_REQUIRED' AFTER 'FX_RATE_MISSING';

RESET statement_timeout;
RESET lock_timeout;
