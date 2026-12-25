import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  addMonths,
  isBusinessDate,
} from '../../../platform/time/business-date';
import { isWeekday, monthWorkingDays } from '../domain/accruals/work-calendar';
import { AdwavePayrollChanges } from './adwave-payroll-changes';
import { PayrollChanges } from './production-payroll/payroll-changes';

export interface CalendarDay {
  readonly day: string;
  readonly isWorking: boolean;
  readonly name: string;
}
export interface ConfirmedMonth {
  readonly month: string;
  readonly workingDays: number;
  readonly confirmedById: string;
  readonly confirmedAt: Date;
}

/** Исключения и подтверждённые месяцы производственного календаря (ADR-29 D3). */
export abstract class WorkCalendarStore {
  abstract exceptions(from: string, to: string): Promise<CalendarDay[]>;
  abstract confirmedMonths(from: string, to: string): Promise<ConfirmedMonth[]>;
  abstract saveDay(day: CalendarDay, actorUserId: string): Promise<CalendarDay>;
  abstract deleteDay(day: string): Promise<void>;
  abstract confirmMonth(
    month: string,
    workingDays: number,
    actorUserId: string,
  ): Promise<ConfirmedMonth>;
  abstract unconfirmMonth(month: string): Promise<void>;
}

export interface CalendarMonthView {
  readonly month: string;
  /** Рабочие дни по текущим исключениям. */
  readonly workingDays: number;
  /** null — месяц не подтверждён: неполный месяц по нему не считается. */
  readonly confirmed: ConfirmedMonth | null;
}

export interface CalendarYearView {
  readonly year: number;
  readonly months: readonly CalendarMonthView[];
  readonly exceptions: readonly CalendarDay[];
}

export interface CalendarDayInput {
  readonly isWorking: boolean;
  readonly name?: string | null;
}

@Injectable()
export class WorkCalendarService {
  constructor(
    private readonly store: WorkCalendarStore,
    private readonly audit: AuditWriter,
    private readonly changes: AdwavePayrollChanges,
    private readonly payroll: PayrollChanges,
  ) {}

  @Transactional()
  async year(year: number): Promise<CalendarYearView> {
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    const [exceptions, confirmed] = await Promise.all([
      this.store.exceptions(from, to),
      this.store.confirmedMonths(from, to),
    ]);
    const months = Array.from({ length: 12 }, (_, index) =>
      addMonths(from, index),
    ).map((month) => ({
      month,
      workingDays: monthWorkingDays({
        month,
        confirmed: false,
        exceptions: exceptions.filter((e) =>
          e.day.startsWith(month.slice(0, 7)),
        ),
      }),
      confirmed: confirmed.find((row) => row.month === month) ?? null,
    }));
    return { year, months, exceptions };
  }

  /**
   * Исключение дня: праздник в будний день или рабочий выходной с названием. Совпадение с
   * обычным графиком снимает исключение. Подтверждённый месяц не меняется (триггер).
   */
  @Transactional()
  async setDay(access: AccessContext, day: string, input: CalendarDayInput) {
    if (!isBusinessDate(day)) throw new DomainError('CALENDAR_DAY_INVALID');
    const before =
      (await this.store.exceptions(day, day)).find((row) => row.day === day) ??
      null;
    if (input.isWorking === isWeekday(day)) {
      if (before) {
        await this.store.deleteDay(day);
        await this.audit.record({
          action: 'DELETE',
          entityType: 'WorkCalendarDay',
          entityId: day,
        });
        await this.changed(day);
      }
      return { day, isWorking: input.isWorking, name: null };
    }
    const name = input.name?.trim();
    if (!name) throw new DomainError('CALENDAR_DAY_INVALID');
    const after = await this.store.saveDay(
      { day, isWorking: input.isWorking, name },
      access.userId,
    );
    await this.audit.recordChange({
      entityType: 'WorkCalendarDay',
      entityId: day,
      before,
      after,
    });
    await this.changed(day);
    return after;
  }

  /** Подтверждение месяца: число рабочих дней фиксируется и сверяется триггером с базой. */
  @Transactional()
  async confirmMonth(access: AccessContext, month: string) {
    const last = addMonths(month, 1);
    const exceptions = (await this.store.exceptions(month, last)).filter(
      (row) => row.day < last,
    );
    const row = await this.store.confirmMonth(
      month,
      monthWorkingDays({ month, confirmed: false, exceptions }),
      access.userId,
    );
    await this.audit.recordChange({
      entityType: 'WorkCalendarMonth',
      entityId: month,
      before: null,
      after: row,
    });
    await this.monthChanged(month);
    return row;
  }

  /** Снять подтверждение можно, пока расчётный месяц открыт (триггер). */
  @Transactional()
  async unconfirmMonth(month: string, reason: string) {
    await this.store.unconfirmMonth(month);
    await this.audit.record({
      action: 'DELETE',
      entityType: 'WorkCalendarMonth',
      entityId: month,
      reason,
    });
    await this.monthChanged(month);
    return { month, confirmed: false };
  }

  private async changed(day: string) {
    await this.changes.detectAll({ type: 'CALENDAR', id: day });
    await this.payroll.everywhere({ source: 'WORK_CALENDAR', sourceId: day });
  }

  /** Ставки по производственному календарю ждут подтверждения месяца; AdWave его не ждёт. */
  private monthChanged(month: string) {
    return this.payroll.everywhere({
      source: 'WORK_CALENDAR',
      sourceId: month,
    });
  }
}
