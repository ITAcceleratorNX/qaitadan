// Публичный API модуля (§4.2 плана): другие модули импортируют только отсюда.
export { FinanceModule } from './finance.module';
export {
  PaymentTermPins,
  type PinnedPaymentTerm,
} from './application/payment-term-pins';
// Сдельная строка за приёмку: Work вызывает в транзакции приёмки (ADR-29 D1)
export { PieceAccruals } from './application/piece-accruals';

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
