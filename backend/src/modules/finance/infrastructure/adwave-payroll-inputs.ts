import { Injectable } from '@nestjs/common';
import {
  addDays,
  addMonths,
  utcToBusinessDate,
  type BusinessDate,
} from '../../../platform/time/business-date';
import type { MonthRunInput, PayRules } from '../domain/adwave-payroll';
import type { AdwaveRole } from '../domain/adwave-scheme';
import { AdwavePayrollInputs } from '../application/adwave-payroll-snapshot';
import { AdwavePayrollSources } from './adwave-payroll-sources';

const day = utcToBusinessDate;

/** Снимок входных данных месяца из базы одним набором запросов. */
@Injectable()
export class PrismaAdwavePayrollInputs extends AdwavePayrollInputs {
  constructor(private readonly sources: AdwavePayrollSources) {
    super();
  }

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
    const [adjustments, balances, exceptions, earlier, carryovers] =
      await Promise.all([
        this.sources.adjustments(directionId, month),
        this.sources.openingBalances(directionId, month),
        this.sources.calendarExceptions(from, to),
        this.sources.hasEarlierRun(directionId, month),
        this.sources.carryovers(directionId, month),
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
      carryovers: carryovers.map((c) => ({
        assignmentId: c.assignmentId,
        employeeId: c.employeeId,
        roleCode: c.roleCode as AdwaveRole,
        periodId: c.periodId,
        projectId: c.projectId,
        periodStartsOn: day(c.periodStartsOn),
        month: day(c.targetMonth),
        from: day(c.fromDay),
        to: day(c.toDay),
        days: c.days,
        periodDays: c.periodDays,
        sharePercent: c.sharePercent.toString(),
        fullAmount: c.fullAmount.toString(),
        amount: c.amount.toString(),
      })),
    };
  }
}
