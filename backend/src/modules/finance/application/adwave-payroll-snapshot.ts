import { createHash } from 'node:crypto';
import type { BusinessDate } from '../../../platform/time/business-date';
import type { MonthRunInput, PayRules } from '../domain/adwave-payroll';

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
