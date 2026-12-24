import type Decimal from 'decimal.js';
import { MoneyDecimal } from '../../../../platform/money/money';
import type { PeriodPlan } from '../accruals/period-economics';
import type { ProductionGap } from '../production-economics';
import type { CostGap, CostLine } from './costs';

export type EconomicsGap =
  CostGap | 'CHECK_MISSING' | 'PARAMETERS_MISSING' | 'ADMIN_BASE_MISSING';

export interface EconomicsFigures {
  readonly status: 'CALCULATED' | 'NOT_CALCULATED';
  readonly reasons: readonly (EconomicsGap | ProductionGap)[];
  /** Части и поправки по утверждённым ведомостям и закреплённым переносам */
  readonly fotApproved: string;
  readonly fotPreliminary: string;
  readonly salaryShare: string;
  /** null — есть пропуски: известная часть — в полях выше */
  readonly fotTotal: string | null;
  readonly fotKnown: string;
  readonly taxAmount: string | null;
  readonly adminShare: string | null;
  readonly costTotal: string | null;
  readonly margin: string | null;
  readonly marginPct: string | null;
}

const zero = () => new MoneyDecimal(0);
const money = (value: Decimal | null) => value?.toFixed(2) ?? null;
const total = (lines: readonly CostLine[]) =>
  lines.reduce((s, l) => s.plus(l.amount), zero());

/**
 * Расчётный факт периода AdWave по модели «Юнит-экономика» (ТЗ 2.6 §5). Пропуск блокирует
 * только зависимые показатели: налог известен без ФОТ, ФОТ — без финансового профиля.
 * Отрицательная маржа сохраняется, при нулевом чеке процент не выводится.
 */
export function adwaveEconomics(input: {
  readonly checkKzt: string | null;
  readonly profile: PeriodPlan['profile'] | null;
  readonly lines: readonly CostLine[];
  readonly gaps: readonly CostGap[];
}): EconomicsFigures {
  const { profile } = input;
  const reasons = new Set<EconomicsGap>(input.gaps);
  const check =
    input.checkKzt === null ? null : new MoneyDecimal(input.checkKzt);
  if (!check) reasons.add('CHECK_MISSING');
  if (!profile) reasons.add('PARAMETERS_MISSING');
  const direct = input.lines.filter((l) => l.kind !== 'SALARY');
  const approved = total(direct.filter((l) => l.confirmed));
  const preliminary = total(direct.filter((l) => !l.confirmed));
  const salary = total(input.lines.filter((l) => l.kind === 'SALARY'));
  const known = approved.plus(preliminary).plus(salary);
  const fot = input.gaps.length === 0 ? known : null;
  const tax = check && profile ? check.times(profile.taxRate) : null;
  const revenue = profile
    ? new MoneyDecimal(profile.plannedProjectsCount).times(
        profile.avgAgencyCheck,
      )
    : null;
  if (revenue && revenue.lte(0)) reasons.add('ADMIN_BASE_MISSING');
  const admin =
    check && profile && revenue?.gt(0)
      ? check.times(profile.adminExpensesTotal).div(revenue)
      : null;
  const cost = fot && tax && admin ? fot.plus(tax).plus(admin) : null;
  const margin = check && cost ? check.minus(cost) : null;
  return {
    status: margin ? 'CALCULATED' : 'NOT_CALCULATED',
    reasons: [...reasons],
    fotApproved: approved.toFixed(2),
    fotPreliminary: preliminary.toFixed(2),
    salaryShare: salary.toFixed(2),
    fotTotal: money(fot),
    fotKnown: known.toFixed(2),
    taxAmount: money(tax),
    adminShare: money(admin),
    costTotal: money(cost),
    margin: money(margin),
    marginPct: margin && check?.gt(0) ? margin.div(check).toFixed(10) : null,
  };
}
