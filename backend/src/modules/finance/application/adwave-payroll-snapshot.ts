import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  addDays,
  addMonths,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import {
  calculateMonthRun,
  type MonthRunInput,
  type PayRules,
} from '../domain/adwave-payroll';
import { AdwavePayrollSources } from '../infrastructure/adwave-payroll-sources';

const day = utcToBusinessDate;

/** Снимок входных данных месяца и результат чистого расчёта над ним. */
@Injectable()
export class AdwavePayrollSnapshot {
  constructor(private readonly sources: AdwavePayrollSources) {}

  async input(
    directionId: string,
    month: BusinessDate,
    calculatedOn: BusinessDate,
    rules: PayRules,
  ): Promise<MonthRunInput> {
    const data = await this.sources.load(directionId, month);
    const from = data.periods.at(0)?.startsOn ?? month;
    const to = data.periods.reduce(
      (max, p) => (p.endsOn > max ? p.endsOn : max),
      addDays(addMonths(month, 1), -1),
    );
    const [adjustments, balances, exceptions, earlier] = await Promise.all([
      this.sources.adjustments(directionId, month),
      this.sources.openingBalances(directionId, month),
      this.sources.calendarExceptions(from, to),
      this.sources.hasEarlierRun(directionId, month),
    ]);
    return {
      month,
      calculatedOn,
      rules,
      periods: data.periods,
      clientPeriods: data.clientPeriods,
      assignments: data.assignments,
      rates: data.rates,
      evaluations: data.evaluations,
      tiktokServiceIds: data.tiktokServiceIds,
      adjustments: adjustments.map((a) => ({
        id: a.id,
        employeeId: a.employeeId,
        targetMonth: day(a.targetMonth),
        kind: a.kind,
        amount: a.amount.toString(),
      })),
      openingBalances: balances.map((b) => ({
        employeeId: b.employeeId,
        month: day(b.month),
        amount: b.amount.toString(),
      })),
      calendarExceptions: exceptions.map((e) => ({
        day: day(e.day),
        isWorking: e.isWorking,
      })),
      firstRun: !earlier,
    };
  }

  calculate(input: MonthRunInput) {
    return calculateMonthRun(input);
  }

  /** Хэш входных данных: тот же набор, дата и правила — тот же результат. */
  hash(input: MonthRunInput) {
    return createHash('sha256')
      .update(
        JSON.stringify(input, (_key, value: unknown) =>
          value instanceof Set ? [...(value as Set<string>)].sort() : value,
        ),
      )
      .digest('hex');
  }
}
