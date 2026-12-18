import Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import type { Tier } from '../adwave-scheme';
import type { Part } from './participation';
import type { Issue, ZeroReason } from './types';

/** Ручное изменение: поправка со знаком или штраф (положительное число, вычитается один раз). */
export interface Adjustment {
  readonly id: string;
  readonly employeeId: string;
  readonly targetMonth: BusinessDate;
  readonly kind: 'ADJUSTMENT' | 'PENALTY';
  readonly amount: string;
}

/** Входящий остаток из прежнего реестра (Excel) на месяц; 0 — подтверждённый ноль. */
export interface OpeningBalance {
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly amount: string;
}

/** Оклад тимлида: шкала из условий и разные проекты с участием тимлида в месяце. */
export interface SalaryInput {
  readonly employeeId: string;
  readonly tiers: readonly Tier[] | null;
  readonly projectIds: readonly string[];
}

export interface SalaryResult {
  readonly amount: string;
  readonly projectIds: readonly string[];
  readonly tier: Tier | null;
  readonly zeroReason?: ZeroReason;
  readonly issue?: Issue;
}

/**
 * Месячный оклад тимлида целиком, один раз на сотрудника: ступень шкалы по числу разных
 * проектов (без повторов из-за разделения интервалов). Нет проектов — нижняя ступень
 * автоматически не назначается.
 */
export function teamLeadSalary(input: SalaryInput): SalaryResult {
  const projectIds = [...new Set(input.projectIds)].sort();
  if (projectIds.length === 0)
    return { amount: '0', projectIds, tier: null, zeroReason: 'NO_PROJECTS' };
  const count = projectIds.length;
  const tier =
    input.tiers?.find(
      (t) => t.lower <= count && (t.upper == null || count <= t.upper),
    ) ?? null;
  if (!tier?.amount)
    return {
      amount: '0',
      projectIds,
      tier: null,
      issue: { code: 'SALARY_SCALE_MISSING' },
    };
  return { amount: tier.amount, projectIds, tier };
}

/** Свод сотрудника за месяц (ТЗ 2.2 §6). Точные суммы; итоги округляются до тенге. */
export interface EmployeeMonth {
  readonly employeeId: string;
  readonly month: BusinessDate;
  /** Части периодов, начавшихся в месяце, за дни этого месяца */
  readonly newParts: string;
  /** Части более ранних периодов за этот месяц + остаток прежнего реестра */
  readonly incoming: string;
  readonly openingBalance: string | null;
  readonly salary: SalaryResult | null;
  readonly penalties: string;
  readonly adjustments: string;
  /** Новые части + оклад − штрафы + поправки месяца */
  readonly monthTotal: string;
  /** Итог месяца + входящий остаток */
  readonly preliminary: string;
  /** Части новых периодов за будущие месяцы с поправками каждого целевого месяца */
  readonly future: readonly {
    readonly month: BusinessDate;
    readonly amount: string;
  }[];
  readonly parts: readonly Part[];
  readonly adjustmentIds: readonly string[];
}

export interface MonthInput {
  readonly month: BusinessDate;
  readonly parts: readonly Part[];
  readonly salaries: readonly SalaryInput[];
  readonly adjustments: readonly Adjustment[];
  readonly openingBalances: readonly OpeningBalance[];
}

const zero = () => new MoneyDecimal(0);
const add = (sum: Decimal, value: string) => sum.plus(value);

/** Округление итога до тенге; части и промежуточные суммы не округляются. */
export const toTenge = (value: Decimal | string) =>
  new MoneyDecimal(value).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);

export function summarizeMonth(input: MonthInput): EmployeeMonth[] {
  const month = firstDayOfMonth(input.month);
  const employees = new Set<string>([
    ...input.parts.map((p) => p.employeeId),
    ...input.salaries.map((s) => s.employeeId),
    ...input.adjustments.map((a) => a.employeeId),
    ...input.openingBalances.map((b) => b.employeeId),
  ]);
  return [...employees]
    .sort()
    .map((employeeId) => employeeMonth(employeeId, month, input));
}

function employeeMonth(
  employeeId: string,
  month: BusinessDate,
  input: MonthInput,
): EmployeeMonth {
  const own = <T extends { employeeId: string }>(rows: readonly T[]) =>
    rows.filter((r) => r.employeeId === employeeId);
  const parts = own(input.parts);
  const adjustments = own(input.adjustments);
  const startedNow = (p: Part) => firstDayOfMonth(p.periodStartsOn) === month;
  const newParts = parts
    .filter((p) => p.month === month && startedNow(p))
    .reduce((s, p) => add(s, p.amount), zero());
  const opening = own(input.openingBalances).find((b) => b.month === month);
  const incoming = parts
    .filter((p) => p.month === month && !startedNow(p))
    .reduce((s, p) => add(s, p.amount), zero())
    .plus(opening?.amount ?? 0);
  const salaryInput = own(input.salaries);
  const salary = salaryInput.length
    ? teamLeadSalary({
        employeeId,
        tiers: salaryInput.find((s) => s.tiers)?.tiers ?? null,
        projectIds: salaryInput.flatMap((s) => s.projectIds),
      })
    : null;
  const current = adjustments.filter((a) => a.targetMonth === month);
  const penalties = sumKind(current, 'PENALTY');
  const corrections = sumKind(current, 'ADJUSTMENT');
  const monthTotal = newParts
    .plus(salary?.amount ?? 0)
    .minus(penalties)
    .plus(corrections);
  return {
    employeeId,
    month,
    newParts: newParts.toString(),
    incoming: incoming.toString(),
    openingBalance: opening?.amount ?? null,
    salary,
    penalties: penalties.toString(),
    adjustments: corrections.toString(),
    monthTotal: monthTotal.toString(),
    preliminary: monthTotal.plus(incoming).toString(),
    future: futureBalance(parts.filter(startedNow), adjustments, month),
    parts,
    adjustmentIds: current.map((a) => a.id),
  };
}

function sumKind(rows: readonly Adjustment[], kind: Adjustment['kind']) {
  return rows
    .filter((a) => a.kind === kind)
    .reduce((s, a) => add(s, a.amount), zero());
}

function futureBalance(
  parts: readonly Part[],
  adjustments: readonly Adjustment[],
  month: BusinessDate,
): EmployeeMonth['future'] {
  const byMonth = new Map<BusinessDate, Decimal>();
  const put = (target: BusinessDate, value: Decimal.Value) => {
    byMonth.set(target, (byMonth.get(target) ?? zero()).plus(value));
  };
  for (const p of parts) if (p.month > month) put(p.month, p.amount);
  for (const a of adjustments)
    if (a.targetMonth > month)
      put(
        a.targetMonth,
        a.kind === 'PENALTY' ? new MoneyDecimal(a.amount).neg() : a.amount,
      );
  return [...byMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([target, amount]) => ({ month: target, amount: amount.toString() }));
}
