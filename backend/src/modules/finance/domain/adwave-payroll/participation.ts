import { MoneyDecimal } from '../../../../platform/money/money';
import {
  addDays,
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import { lastDayOfMonth } from '../accruals/work-calendar';
import type { AdwaveRole } from '../adwave-scheme';
import { maxDate, minDate, type PayCalendar } from './pay-calendar';
import { HUNDRED } from './rate-value';
import type { Issue, PeriodFacts } from './types';

/** Отрезок, на котором постоянны сотрудник, роль, доля и ставка (одно назначение). */
export interface Participation {
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly roleCode: AdwaveRole;
  readonly validFrom: BusinessDate;
  /** Включительно; null — до конца периода */
  readonly validTo: BusinessDate | null;
  readonly sharePercent: string;
  /** Начисление за полный период по ставке назначения (при передаче — исходной) */
  readonly fullAmount: string;
}

/**
 * Часть начисления: участие в одном календарном месяце.
 * amount = полный период × доля / 100 × дни участия / дни периода — без округления.
 */
export interface Part {
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly roleCode: AdwaveRole;
  readonly periodId: string;
  readonly projectId: string;
  readonly periodStartsOn: BusinessDate;
  /** Первое число месяца, за который полагается сумма */
  readonly month: BusinessDate;
  readonly from: BusinessDate;
  readonly to: BusinessDate;
  readonly days: number;
  readonly periodDays: number;
  readonly sharePercent: string;
  readonly fullAmount: string;
  readonly amount: string;
  /** Сумма закреплена переносом закрытого месяца (ТЗ 2.3–2.4), а не пересчитана */
  readonly carried?: boolean;
}

export interface PeriodSplit {
  readonly parts: readonly Part[];
  readonly periodDays: number;
  /** Последний оплачиваемый день: дата расторжения с возвратом или конец периода */
  readonly workEndsOn: BusinessDate;
  readonly issues: readonly (Issue & { readonly roleCode?: AdwaveRole })[];
}

/**
 * Последний оплачиваемый день. Расторжение обрезает период, только если клиенту
 * возвращают деньги; без возврата период оплачивается целиком, как в таблице учёта
 * AdWave (решение 20.12.2026). Приостановку по аналогии не считаем.
 */
export function workEnd(period: PeriodFacts): BusinessDate {
  return period.isRefund && period.terminatedOn
    ? minDate(period.terminatedOn, period.endsOn)
    : period.endsOn;
}

/**
 * Делит участие в периоде на части по календарным месяцам (ТЗ 2.2 §5). Делитель — рабочие
 * дни исходного периода целиком, даже при расторжении. Роль с суммой долей выше 100 % в
 * какой-либо день блокируется: её части не создаются, свободная доля не распределяется.
 */
export function splitPeriod(
  period: PeriodFacts,
  participations: readonly Participation[],
  calendar: PayCalendar,
): PeriodSplit {
  const periodDays = calendar.count(period.startsOn, period.endsOn);
  const end = workEnd(period);
  const issues: PeriodSplit['issues'][number][] = [];
  if (periodDays === 0) issues.push({ code: 'CALENDAR_ZERO_DAYS' });
  if (period.suspendedOn) issues.push({ code: 'SUSPENSION_RULE_MISSING' });
  const blocked = overbookedRoles(period, participations);
  for (const role of blocked)
    issues.push({ code: 'SHARE_EXCEEDED', roleCode: role });
  const parts =
    periodDays === 0
      ? []
      : participations
          .filter((p) => !blocked.has(p.roleCode))
          .flatMap((p) => monthParts(period, p, end, periodDays, calendar));
  return { parts, periodDays, workEndsOn: end, issues };
}

function monthParts(
  period: PeriodFacts,
  p: Participation,
  end: BusinessDate,
  periodDays: number,
  calendar: PayCalendar,
): Part[] {
  const from = maxDate(period.startsOn, p.validFrom);
  const to = p.validTo ? minDate(end, p.validTo) : end;
  const parts: Part[] = [];
  for (
    let month = firstDayOfMonth(from);
    month <= to;
    month = addMonths(month, 1)
  ) {
    const segmentFrom = maxDate(from, month);
    const segmentTo = minDate(to, lastDayOfMonth(month));
    const days = calendar.count(segmentFrom, segmentTo);
    if (days === 0) continue;
    const amount = new MoneyDecimal(p.fullAmount)
      .times(p.sharePercent)
      .dividedBy(HUNDRED)
      .times(days)
      .dividedBy(periodDays);
    parts.push({
      assignmentId: p.assignmentId,
      employeeId: p.employeeId,
      roleCode: p.roleCode,
      periodId: period.periodId,
      projectId: period.projectId,
      periodStartsOn: period.startsOn,
      month,
      from: segmentFrom,
      to: segmentTo,
      days,
      periodDays,
      sharePercent: p.sharePercent,
      fullAmount: p.fullAmount,
      amount: amount.toString(),
    });
  }
  return parts;
}

/** Роли, у которых хотя бы в один день периода сумма долей больше 100 %. */
function overbookedRoles(
  period: PeriodFacts,
  participations: readonly Participation[],
): Set<AdwaveRole> {
  const blocked = new Set<AdwaveRole>();
  for (let day = period.startsOn; day <= period.endsOn; day = addDays(day, 1)) {
    const load = new Map<AdwaveRole, InstanceType<typeof MoneyDecimal>>();
    for (const p of participations) {
      if (p.validFrom > day || (p.validTo != null && p.validTo < day)) continue;
      load.set(
        p.roleCode,
        (load.get(p.roleCode) ?? new MoneyDecimal(0)).plus(p.sharePercent),
      );
    }
    for (const [role, share] of load) if (share.gt(HUNDRED)) blocked.add(role);
  }
  return blocked;
}

/**
 * Возврат клиенту при расторжении: сумма проекта × (1 − оплачиваемые рабочие дни / рабочие
 * дни полного периода). Показывается один раз по проекту, отдельно от зарплаты.
 */
export function refundAmount(
  period: PeriodFacts,
  calendar: PayCalendar,
): { amount: string; paidDays: number; periodDays: number } | null {
  if (!period.isRefund || !period.terminatedOn || period.projectAmount == null)
    return null;
  const periodDays = calendar.count(period.startsOn, period.endsOn);
  if (periodDays === 0) return null;
  const paidDays = calendar.count(period.startsOn, workEnd(period));
  const amount = new MoneyDecimal(period.projectAmount).times(
    new MoneyDecimal(1).minus(new MoneyDecimal(paidDays).dividedBy(periodDays)),
  );
  return { amount: amount.toString(), paidDays, periodDays };
}
