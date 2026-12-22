import { createHash } from 'node:crypto';
import { MoneyDecimal } from '../../../platform/money/money';
import type { BusinessDate } from '../../../platform/time/business-date';
import type {
  MonthRun,
  MonthRunInput,
  PayRules,
} from '../domain/adwave-payroll';

/**
 * Снимок входных данных месяца AdWave: периоды, назначения, ставки, оценки, поправки,
 * остатки и календарь. Реализация читает базу (infrastructure).
 */
export abstract class AdwavePayrollInputs {
  abstract input(
    directionId: string,
    month: BusinessDate,
    calculatedOn: BusinessDate,
    rules: PayRules,
  ): Promise<MonthRunInput>;
}

/** Хэш входных данных: тот же набор, дата и правила — тот же результат. */
export function inputHash(input: MonthRunInput) {
  return createHash('sha256')
    .update(
      JSON.stringify(input, (_key, value: unknown) =>
        value instanceof Set ? [...(value as Set<string>)].sort() : value,
      ),
    )
    .digest('hex');
}

/**
 * Хэш результата: строки, части, оклады, поправки и пропуски. Имён, версий записей и даты
 * расчёта в нём нет, поэтому сохранение без значимых изменений его не меняет (ТЗ 2.5 §2).
 */
export function resultHash(run: MonthRun) {
  const sorted = (rows: readonly unknown[]) =>
    rows.map((row) => JSON.stringify(row)).sort();
  return createHash('sha256')
    .update(
      JSON.stringify([
        sorted(run.items),
        // Закрепление переноса без изменения суммы новым результатом не считается
        sorted(
          run.parts.map((p) => ({
            ...p,
            amount: comparable(p.amount),
            fullAmount: comparable(p.fullAmount),
            carried: undefined,
          })),
        ),
        sorted(
          run.employees.map((e) => ({
            employeeId: e.employeeId,
            openingBalance: e.openingBalance,
            salary: e.salary,
            preliminary: comparable(e.preliminary),
            future: e.future.map((f) => [f.month, comparable(f.amount)]),
            adjustmentIds: [...e.adjustmentIds].sort(),
          })),
        ),
        sorted(run.issues),
        sorted(run.refunds),
      ]),
    )
    .digest('hex');
}

/** Перенос хранится с точностью базы (10 знаков), расчёт — с полной: сравнение по 6. */
const comparable = (amount: string) => new MoneyDecimal(amount).toFixed(6);
