// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { FinanceModule } from './finance.module';
export {
  PaymentTermPins,
  type PinnedPaymentTerm,
} from './application/payment-term-pins';
// Отрезки условий внутри назначения: одно правило границ для команды, приёмки и расчёта
export {
  boundedSegments,
  segmentOn,
  type TermSegment,
} from './domain/term-segments';
// Новые условия сотрудника: проекты закрепляют их в назначениях без ставки
export {
  PaymentTermHook,
  type NewBaseTerm,
  type ProjectRates,
} from './application/payment-term-hook';
// Готовность участия к расчёту Production: пометка в команде и загрузке (ТЗ 3.1 §5)
export {
  type AssignmentReadiness,
  PayrollReadiness,
} from './application/payroll-readiness';
export { CalculatedPercentResponse } from './api/dto/payroll-inputs.dto';
// Доля позиции: одна и та же в команде и во входных данных расчёта
export { volumePercent } from './domain/pay-percent';
// Ставки AdWave: проекты закрепляют их при подтверждении, замене и передаче (ТЗ 2.1)
export { AdwaveRates } from './application/adwave-rates';
// Оценка качества (ТЗ 2.2): проекты помечают черновики расчёта устаревшими и показывают
// долю бонуса по шкале закреплённой ставки
// Автоматический перерасчёт (ТЗ 2.5): проекты сообщают о правке в её транзакции
export {
  AdwavePayrollChanges,
  type ChangeSource,
} from './application/adwave-payroll-changes';
// То же для Production (ADR-36 п. 9): правка пишет запись в очередь
export {
  PayrollChanges,
  type PayrollChangeSource,
} from './application/production-payroll/payroll-changes';
export { AdwavePayrollRefresher } from './application/adwave-payroll-refresher';
export {
  AdwavePayrollStaleness,
  monthsBetween,
} from './application/adwave-payroll-staleness';
export {
  QUALITY_CRITERIA_FIELDS,
  qualityPercent,
  qualityScore,
} from './domain/adwave-payroll';
// Сдельная строка за приёмку: Work вызывает в транзакции приёмки (ADR-29 D1)
export { PieceAccruals } from './application/piece-accruals';
// Агрегаты начислений для аналитики (Dev 2, план финансов §5)
export { FinanceFacade } from './application/finance-facade';
export type {
  AccrualSummaryFilter,
  AccrualSummaryRow,
} from './application/finance-query';

// Калькулятор проекта: чистые функции, их вызывает модуль продаж (карточка сделки).
export {
  calculateProject,
  CALCULATION_PROBLEMS,
  type CalculationLine,
  type CalculationProblem,
  type CalculationProblemCode,
  type CalculationTotals,
  type FinancialProfile,
  type ProjectCalculation,
  type RateCardTerms,
  type RateScheme,
  type ResourceRequest,
} from './domain/project-calculation';

// Область начислений — для сводной аналитики (reporting).
export { scopedAccruals as accrualsInScope } from './infrastructure/accrual-where';
