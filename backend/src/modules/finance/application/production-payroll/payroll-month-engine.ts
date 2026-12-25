import { Injectable } from '@nestjs/common';
import type { BusinessDate } from '../../../../platform/time/business-date';
import {
  type EntryPlan,
  type FxLookup,
  type PayrollLine,
  payrollMonth,
  type PayrollMonthInput,
  planEntries,
} from '../../domain/production-payroll';
import { AccrualRates } from '../accrual-rates';
import { PayrollEntryStore } from './payroll-entries';
import { PayrollMonthInputs } from './payroll-month-inputs';
import type { PayrollScope } from './payroll-month-sources';

/** Расчёт месяца и его отличия от реестра. Ничего не записано. */
export interface MonthEvaluation {
  readonly lines: readonly PayrollLine[];
  readonly plans: readonly EntryPlan[];
  readonly approvedAdjustments: ReadonlySet<string>;
}

/** Одно чтение и один расчёт для кнопки, обновления, предпросмотра и экономики (ADR-36 п. 4). */
@Injectable()
export class PayrollMonthEngine {
  constructor(
    private readonly inputs: PayrollMonthInputs,
    private readonly entries: PayrollEntryStore,
    private readonly rates: AccrualRates,
  ) {}

  async evaluate(
    scope: PayrollScope,
    month: BusinessDate,
  ): Promise<MonthEvaluation> {
    const input = await this.inputs.collect(scope, month);
    const lines = payrollMonth(input, await this.exchange(input));
    return {
      lines,
      plans: planEntries(lines, await this.entries.stored(scope, month)),
      approvedAdjustments: new Set(
        input.adjustments
          .filter(({ isApproved }) => isApproved)
          .map(({ accrualId }) => accrualId),
      ),
    };
  }

  /** Курсы на даты приёмок: чистая функция сама базу не читает. */
  private async exchange({ pieces }: PayrollMonthInput): Promise<FxLookup> {
    const key = (currency: string, on: string) => `${currency}:${on}`;
    const needed = new Map(
      pieces.flatMap(({ term, work }) =>
        term && term.currency !== 'KZT'
          ? [
              [
                key(term.currency, work.acceptedOn),
                { currency: term.currency, on: work.acceptedOn },
              ] as const,
            ]
          : [],
      ),
    );
    const rates = new Map(
      await Promise.all(
        [...needed].map(
          async ([id, { currency, on }]) =>
            [id, await this.rates.find(currency, on)] as const,
        ),
      ),
    );
    return (currency, on) => rates.get(key(currency, on)) ?? null;
  }
}
