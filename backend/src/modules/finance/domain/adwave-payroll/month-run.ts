import {
  addDays,
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import {
  ADWAVE_ROLES,
  type AdwaveGrade,
  type AdwaveRole,
  type Tier,
} from '../adwave-scheme';
import { clientPeriodNumbers, type ClientPeriod } from './client-periods';
import { fullPeriodAmount, type FullPeriodResult } from './full-period';
import {
  summarizeMonth,
  type Adjustment,
  type EmployeeMonth,
  type OpeningBalance,
  type SalaryInput,
} from './month-summary';
import { payCalendar } from './pay-calendar';
import {
  refundAmount,
  splitPeriod,
  type Part,
  type Participation,
} from './participation';
import { QUALITY_CRITERIA_FIELDS } from './quality';
import type {
  IssueCode,
  PayRules,
  PeriodFacts,
  QualityDecision,
  RateTerms,
  RateValue,
} from './types';

export interface RunPeriod {
  readonly id: string;
  readonly projectId: string;
  readonly clientId: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
  readonly facts: {
    readonly serviceId: string | null;
    readonly isTemporary: boolean;
    readonly projectAmount: string | null;
    readonly kpiAmount: string | null;
    readonly isRefund: boolean;
    readonly terminatedOn: BusinessDate | null;
    readonly suspendedOn: BusinessDate | null;
    readonly churnReason: 'OUR_FAULT' | 'NOT_OUR_FAULT' | null;
  } | null;
}

export interface RunAssignment {
  readonly id: string;
  readonly projectId: string | null;
  readonly employeeId: string;
  readonly projectRoleId: string;
  readonly roleCode: string;
  readonly validFrom: BusinessDate;
  /** Последний день участия включительно; null — бессрочно */
  readonly lastDay: BusinessDate | null;
  readonly sharePercent: string;
}

export interface RunRate {
  readonly assignmentId: string;
  readonly periodId: string;
  readonly rateGrade: string | null;
  readonly parameters: {
    readonly bonusStep?: number | null;
    readonly components?: readonly ({ code: string } & RateValue)[];
    readonly tiers?: readonly Tier[];
  };
}

export type RunEvaluation = {
  readonly periodId: string;
  readonly employeeId: string;
  readonly projectRoleId: string;
  readonly bonusDecision: boolean | null;
} & Readonly<Record<(typeof QUALITY_CRITERIA_FIELDS)[number], number | null>>;

export interface MonthRunInput {
  readonly month: BusinessDate;
  readonly calculatedOn: BusinessDate;
  readonly rules: PayRules;
  readonly periods: readonly RunPeriod[];
  readonly clientPeriods: readonly ClientPeriod[];
  readonly assignments: readonly RunAssignment[];
  readonly rates: readonly RunRate[];
  readonly evaluations: readonly RunEvaluation[];
  readonly tiktokServiceIds: ReadonlySet<string>;
  readonly adjustments: readonly Adjustment[];
  readonly openingBalances: readonly OpeningBalance[];
  readonly calendarExceptions: readonly {
    day: BusinessDate;
    isWorking: boolean;
  }[];
  /** Первый запуск направления: входящий остаток прежнего реестра обязателен */
  readonly firstRun: boolean;
  /**
   * Переносы закрытых месяцев на этот месяц (ТЗ 2.3–2.4 §4): для части с таким ключом
   * берётся закреплённая сумма. Остаток попадает в месяц один раз и не пересчитывается.
   */
  readonly carryovers?: readonly Part[];
}

export type RunIssueCode =
  IssueCode | 'RATE_NOT_FIXED' | 'OPENING_BALANCE_UNKNOWN';

/** Пропуск со ссылкой на запись, которую нужно исправить. */
export interface RunIssue {
  readonly code: RunIssueCode;
  readonly field?: string;
  readonly periodId?: string;
  readonly projectId?: string;
  readonly assignmentId?: string;
  readonly employeeId?: string;
}

export interface RunItem {
  readonly periodId: string;
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly projectId: string;
  readonly projectRoleId: string;
  readonly roleCode: AdwaveRole;
  /** null — ставка не закреплена, сумма неизвестна */
  readonly result: FullPeriodResult | null;
  readonly issues: readonly RunIssue[];
  readonly inputs: {
    readonly facts: PeriodFacts;
    readonly rateGrade: string | null;
    readonly quality: QualityDecision | null;
    readonly sharePercent: string;
    readonly validFrom: BusinessDate;
    readonly lastDay: BusinessDate | null;
  };
}

export interface MonthRun {
  readonly items: readonly RunItem[];
  /** Части за выбранный и последующие месяцы: более ранние уже входили в прошлые запуски */
  readonly parts: readonly Part[];
  readonly employees: readonly (EmployeeMonth & {
    readonly issues: readonly RunIssue[];
    readonly complete: boolean;
  })[];
  readonly issues: readonly RunIssue[];
  readonly refunds: readonly {
    readonly periodId: string;
    readonly projectId: string;
    readonly amount: string;
    readonly paidDays: number;
    readonly periodDays: number;
  }[];
}

const isAdwaveRole = (code: string): code is AdwaveRole =>
  (ADWAVE_ROLES as readonly string[]).includes(code);

const overlaps = (a: RunAssignment, from: BusinessDate, to: BusinessDate) =>
  a.validFrom <= to && (a.lastDay == null || a.lastDay >= from);

/**
 * Расчёт месяца по снимку данных (ТЗ 2.2 §2–6): начисление каждого назначения за полный
 * период, части по месяцам, оклады тимлидов и свод сотрудников. Пропуски не останавливают
 * расчёт остальных строк: сумма сотрудника с пропуском — предварительная.
 */
export function calculateMonthRun(input: MonthRunInput): MonthRun {
  const month = firstDayOfMonth(input.month);
  const calendar = payCalendar(input.rules.calendar, input.calendarExceptions);
  const numbers = clientPeriodNumbers(input.clientPeriods);
  const items: RunItem[] = [];
  const parts: Part[] = [];
  const issues: RunIssue[] = [];
  const refunds: MonthRun['refunds'][number][] = [];
  for (const period of input.periods) {
    const facts = periodFacts(period, numbers.get(period.id) ?? null, input);
    const members = input.assignments.filter(
      (a) =>
        a.projectId === period.projectId &&
        isAdwaveRole(a.roleCode) &&
        overlaps(a, period.startsOn, period.endsOn),
    );
    const periodItems = members.map((a) => item(period, facts, a, input));
    items.push(...periodItems);
    const split = splitPeriod(
      facts,
      periodItems.map((i) => participation(i)),
      calendar,
    );
    const priced = new Set(
      periodItems.filter((i) => i.result).map((i) => i.assignmentId),
    );
    parts.push(
      ...split.parts.filter(
        (p) => priced.has(p.assignmentId) && p.month >= month,
      ),
    );
    for (const issue of split.issues) {
      const affected = issue.roleCode
        ? periodItems.filter((i) => i.roleCode === issue.roleCode)
        : periodItems;
      for (const i of affected)
        issues.push({
          code: issue.code,
          periodId: period.id,
          projectId: period.projectId,
          assignmentId: i.assignmentId,
          employeeId: i.employeeId,
        });
    }
    const refund = refundAmount(facts, calendar);
    if (
      refund &&
      firstDayOfMonth(facts.terminatedOn ?? period.endsOn) === month
    )
      refunds.push({
        periodId: period.id,
        projectId: period.projectId,
        ...refund,
      });
  }
  const merged = withCarryovers(parts, input.carryovers ?? [], month);
  issues.push(...items.flatMap((i) => i.issues));
  const salaries = salaryInputs(input, month);
  if (
    input.firstRun &&
    input.openingBalances.length === 0 &&
    input.periods.some((p) => p.startsOn < month)
  )
    issues.push({ code: 'OPENING_BALANCE_UNKNOWN' });
  const summaries = summarizeMonth({
    month,
    parts: merged,
    salaries,
    adjustments: input.adjustments,
    openingBalances: input.openingBalances,
  });
  const employees = summaries.map((summary) => {
    const own = issues.filter((i) => i.employeeId === summary.employeeId);
    const salaryIssue = summary.salary?.issue
      ? [{ code: summary.salary.issue.code, employeeId: summary.employeeId }]
      : [];
    const all = [...own, ...salaryIssue];
    issues.push(...salaryIssue);
    return { ...summary, issues: dedupe(all), complete: all.length === 0 };
  });
  return { items, parts: merged, employees, issues: dedupe(issues), refunds };
}

/**
 * Части месяца с закреплёнными переносами: сумма части, перенесённой закрытым месяцем,
 * заменяется закреплённой; перенос без пересчитанной части (назначение изменилось после
 * закрытия) всё равно входит в месяц — один раз.
 */
function withCarryovers(
  parts: readonly Part[],
  carryovers: readonly Part[],
  month: BusinessDate,
): Part[] {
  const key = (p: Part) => `${p.periodId}/${p.assignmentId}/${p.month}`;
  const fixed = new Map(
    carryovers.filter((c) => c.month === month).map((c) => [key(c), c]),
  );
  const merged = parts.map((p) => {
    const carried = fixed.get(key(p));
    if (!carried) return p;
    fixed.delete(key(p));
    return { ...p, amount: carried.amount, carried: true };
  });
  return [
    ...merged,
    ...[...fixed.values()].map((c) => ({ ...c, carried: true })),
  ];
}

function periodFacts(
  period: RunPeriod,
  clientPeriodNo: number | null,
  input: MonthRunInput,
): PeriodFacts {
  const facts = period.facts;
  return {
    periodId: period.id,
    projectId: period.projectId,
    clientId: period.clientId,
    startsOn: period.startsOn,
    endsOn: period.endsOn,
    serviceId: facts?.serviceId ?? null,
    isTiktok: facts?.serviceId
      ? input.tiktokServiceIds.has(facts.serviceId)
      : null,
    projectAmount: facts?.projectAmount ?? null,
    kpiAmount: facts?.kpiAmount ?? null,
    isTemporary: facts?.isTemporary ?? false,
    churn: facts?.churnReason ?? 'ACTIVE',
    isRefund: facts?.isRefund ?? false,
    terminatedOn: facts?.terminatedOn ?? null,
    suspendedOn: facts?.suspendedOn ?? null,
    clientPeriodNo,
  };
}

function item(
  period: RunPeriod,
  facts: PeriodFacts,
  a: RunAssignment,
  input: MonthRunInput,
): RunItem {
  const roleCode = a.roleCode as AdwaveRole;
  const ref = {
    periodId: period.id,
    projectId: period.projectId,
    assignmentId: a.id,
    employeeId: a.employeeId,
  };
  const rate = input.rates.find(
    (r) => r.assignmentId === a.id && r.periodId === period.id,
  );
  const evaluation = input.evaluations.find(
    (e) =>
      e.periodId === period.id &&
      e.employeeId === a.employeeId &&
      e.projectRoleId === a.projectRoleId,
  );
  const quality: QualityDecision | null = evaluation
    ? {
        scores: QUALITY_CRITERIA_FIELDS.map((f) => evaluation[f]),
        bonus: evaluation.bonusDecision,
      }
    : null;
  const result = rate
    ? fullPeriodAmount({
        period: facts,
        terms: terms(roleCode, rate),
        quality,
        calculatedOn: input.calculatedOn,
        rules: input.rules,
      })
    : null;
  const itemIssues: RunIssue[] = result
    ? result.issues.map((i) => ({ ...ref, code: i.code, field: i.field }))
    : [{ ...ref, code: 'RATE_NOT_FIXED' }];
  return {
    ...ref,
    projectRoleId: a.projectRoleId,
    roleCode,
    result,
    issues: itemIssues,
    inputs: {
      facts,
      rateGrade: rate?.rateGrade ?? null,
      quality,
      sharePercent: a.sharePercent,
      validFrom: a.validFrom,
      lastDay: a.lastDay,
    },
  };
}

function terms(roleCode: AdwaveRole, rate: RunRate): RateTerms {
  const components: Record<string, RateValue> = {};
  for (const c of rate.parameters.components ?? []) components[c.code] = c;
  return {
    roleCode,
    grade: (rate.rateGrade as AdwaveGrade | null) ?? null,
    components,
    qualityTiers:
      roleCode === 'TARGETOLOGIST' ? (rate.parameters.tiers ?? []) : [],
    bonusStep: rate.parameters.bonusStep ?? null,
  };
}

function participation(i: RunItem): Participation {
  return {
    assignmentId: i.assignmentId,
    employeeId: i.employeeId,
    roleCode: i.roleCode,
    validFrom: i.inputs.validFrom,
    validTo: i.inputs.lastDay,
    sharePercent: i.inputs.sharePercent,
    fullAmount: i.result?.amount ?? '0',
  };
}

/**
 * Оклад тимлида: разные проекты, где тимлид участвует хотя бы один день месяца, и шкала
 * из закреплённой ставки тимлида. Без шкалы — пропуск, без проектов — оклада нет.
 */
function salaryInputs(
  input: MonthRunInput,
  month: BusinessDate,
): SalaryInput[] {
  const last = addDays(addMonths(month, 1), -1);
  const byEmployee = new Map<
    string,
    { projects: Set<string>; tiers: Tier[] | null }
  >();
  for (const a of input.assignments) {
    if (a.roleCode !== 'TEAM_LEAD' || !a.projectId || !overlaps(a, month, last))
      continue;
    const entry = byEmployee.get(a.employeeId) ?? {
      projects: new Set(),
      tiers: null,
    };
    entry.projects.add(a.projectId);
    const tiers = input.rates.find((r) => r.assignmentId === a.id)?.parameters
      .tiers;
    if (!entry.tiers && tiers?.length) entry.tiers = [...tiers];
    byEmployee.set(a.employeeId, entry);
  }
  return [...byEmployee].map(([employeeId, e]) => ({
    employeeId,
    tiers: e.tiers,
    projectIds: [...e.projects],
  }));
}

function dedupe(issues: readonly RunIssue[]): RunIssue[] {
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = JSON.stringify(i);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
