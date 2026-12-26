import { MoneyDecimal } from '../../../../platform/money/money';
import {
  addDays,
  addMonths,
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';

/** Почему расходы AdWave периода неполны: причина вместо подставленной суммы. */
export type CostGap =
  | 'MONTH_NOT_CALCULATED'
  | 'LINES_NEED_REVIEW'
  | 'SALARY_BASE_MISSING'
  | 'SALARY_SPLIT_RULE_MISSING'
  | 'ADJUSTMENT_PERIOD_AMBIGUOUS'
  /** Роли нет в расчёте 2.2, а другого начисления за проект у сотрудника нет */
  | 'ROLE_NOT_CALCULATED';

export interface CostProblem {
  readonly code: CostGap;
  readonly month?: BusinessDate;
  readonly employeeId?: string;
  readonly assignmentId?: string;
  /** Код пропуска расчёта 2.2 */
  readonly issue?: string;
}

export interface PeriodSpan {
  readonly id: string;
  readonly projectId: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

export interface CostRun {
  readonly id: string;
  readonly month: BusinessDate;
  /** Ведомость месяца утверждена или закрыта: суммы подтверждены */
  readonly locked: boolean;
  readonly adjustmentIds: ReadonlySet<string>;
  readonly salaries: readonly {
    readonly employeeId: string;
    readonly amount: string;
    readonly projectIds: readonly string[];
    readonly issue: string | null;
  }[];
}

export interface CostPart {
  readonly runId: string;
  readonly periodId: string;
  readonly assignmentId: string;
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly amount: string;
}

/** Действующие расчёты и основания направления; пересечение с периодом отбирает домен. */
export interface CostData {
  readonly runs: readonly CostRun[];
  readonly parts: readonly CostPart[];
  readonly issues: readonly {
    readonly runId: string;
    readonly periodId: string;
    readonly assignmentId: string;
    readonly employeeId: string;
    readonly code: string;
  }[];
  readonly carryovers: readonly Omit<CostPart, 'runId'>[];
  readonly adjustments: readonly {
    readonly id: string;
    readonly projectId: string;
    readonly employeeId: string;
    readonly month: BusinessDate;
    readonly kind: 'ADJUSTMENT' | 'PENALTY';
    readonly amount: string;
  }[];
  /** Тимлиды проектов: `lastDay` включается */
  readonly leads: readonly {
    readonly projectId: string;
    readonly employeeId: string;
    readonly validFrom: BusinessDate;
    readonly lastDay: BusinessDate | null;
  }[];
  /**
   * Участники с ролью вне расчёта 2.2 (дизайнер, монтажёр) и без сдельных условий.
   * `coveredPeriodIds` — периоды, где у сотрудника уже есть строка общего реестра.
   */
  readonly outsiders: readonly {
    readonly projectId: string;
    readonly employeeId: string;
    readonly assignmentId: string;
    readonly validFrom: BusinessDate;
    readonly lastDay: BusinessDate | null;
    readonly coveredPeriodIds: readonly string[];
  }[];
  /** Плановое число проектов из условий тимлида на месяц; null — не согласовано */
  readonly plannedProjects: (
    employeeId: string,
    month: BusinessDate,
  ) => number | null;
  /** Все периоды проектов: по ним видно, что месяц делят два периода */
  readonly periods: readonly PeriodSpan[];
}

export interface CostLine {
  readonly kind: 'PART' | 'SALARY' | 'ADJUSTMENT';
  readonly month: BusinessDate;
  readonly employeeId: string;
  /** Точная сумма со знаком: штраф уже вычтен */
  readonly amount: string;
  readonly confirmed: boolean;
  readonly runId: string | null;
  readonly assignmentId?: string;
  readonly adjustmentId?: string;
  readonly salary?: {
    readonly amount: string;
    readonly plannedProjects: number;
    readonly projectCount: number;
  };
}

export interface PeriodCosts {
  readonly lines: readonly CostLine[];
  readonly problems: readonly CostProblem[];
  readonly runIds: readonly string[];
}

const monthEnd = (month: BusinessDate) => addDays(addMonths(month, 1), -1);
const overlap = (
  from: BusinessDate,
  to: BusinessDate | null,
  start: BusinessDate,
  end: BusinessDate,
) => from <= end && (to === null || to >= start);

export function monthsOf(period: Pick<PeriodSpan, 'startsOn' | 'endsOn'>) {
  const months: BusinessDate[] = [];
  for (
    let month = firstDayOfMonth(period.startsOn);
    month <= period.endsOn;
    month = addMonths(month, 1)
  )
    months.push(month);
  return months;
}

/**
 * Расходы договорного периода на зарплату AdWave (ТЗ 2.6 §4–5). Часть начисления берётся
 * один раз — за месяц работы: из расчёта этого месяца, а пока его нет — из расчёта, где
 * период начался. Перенос меняет способ показа, а не расход. Поправка входит со знаком,
 * доля оклада — один раз на сотрудника, проект и месяц.
 */
export function periodCosts(period: PeriodSpan, data: CostData): PeriodCosts {
  const lines: CostLine[] = [];
  const problems: CostProblem[] = [];
  const used = new Set<string>();
  const runOf = new Map(data.runs.map((r) => [r.month, r]));
  const start = firstDayOfMonth(period.startsOn);
  for (const month of monthsOf(period)) {
    const own = runOf.get(month) ?? null;
    const run =
      own ??
      data.runs
        .filter((r) => r.month >= start && r.month < month)
        .sort((a, b) => b.month.localeCompare(a.month))[0] ??
      null;
    if (run) used.add(run.id);
    else problems.push({ code: 'MONTH_NOT_CALCULATED', month });
    lines.push(...parts(period, month, run, data));
    const salary = salaryLines(period, month, own, data);
    lines.push(...salary.lines);
    // Месяц без расчёта назван один раз: и для частей, и для оклада
    problems.push(
      ...salary.problems.filter(
        (p) => run !== null || p.code !== 'MONTH_NOT_CALCULATED',
      ),
    );
  }
  problems.push(
    ...data.issues
      .filter((i) => i.periodId === period.id && used.has(i.runId))
      .map((i) => ({
        code: 'LINES_NEED_REVIEW' as const,
        employeeId: i.employeeId,
        assignmentId: i.assignmentId,
        issue: i.code,
      })),
  );
  const corrections = adjustmentLines(period, runOf, data);
  lines.push(...corrections.lines);
  problems.push(...corrections.problems);
  problems.push(...outsiderProblems(period, corrections.lines, data));
  return { lines, problems: unique(problems), runIds: [...used] };
}

/**
 * Участник, чью работу не считает ни 2.2, ни приёмка: без предупреждения ФОТ проекта
 * выглядел бы полным. Доплата поправкой по проекту закрывает пропуск, штраф — нет.
 */
function outsiderProblems(
  period: PeriodSpan,
  corrections: readonly CostLine[],
  data: CostData,
): CostProblem[] {
  return data.outsiders
    .filter(
      (o) =>
        o.projectId === period.projectId &&
        overlap(o.validFrom, o.lastDay, period.startsOn, period.endsOn) &&
        !o.coveredPeriodIds.includes(period.id) &&
        !corrections.some(
          (l) => l.employeeId === o.employeeId && !l.amount.startsWith('-'),
        ),
    )
    .map((o) => ({
      code: 'ROLE_NOT_CALCULATED' as const,
      employeeId: o.employeeId,
      assignmentId: o.assignmentId,
    }));
}

function parts(
  period: PeriodSpan,
  month: BusinessDate,
  run: CostRun | null,
  data: CostData,
): CostLine[] {
  const carried = data.carryovers.filter(
    (c) => c.periodId === period.id && c.month === month,
  );
  const key = (assignmentId: string) =>
    carried.find((c) => c.assignmentId === assignmentId);
  const own = data.parts.filter(
    (p) => p.runId === run?.id && p.periodId === period.id && p.month === month,
  );
  const line = (p: Omit<CostPart, 'runId'>, confirmed: boolean): CostLine => ({
    kind: 'PART',
    month,
    employeeId: p.employeeId,
    assignmentId: p.assignmentId,
    amount: p.amount,
    confirmed,
    runId: run?.id ?? null,
  });
  return [
    ...own.map((p) =>
      line(p, Boolean(run?.locked) || key(p.assignmentId) !== undefined),
    ),
    // Назначение снято после закрытия: закреплённый перенос остаётся расходом
    ...carried
      .filter((c) => !own.some((p) => p.assignmentId === c.assignmentId))
      .map((c) => line(c, true)),
  ];
}

function salaryLines(
  period: PeriodSpan,
  month: BusinessDate,
  run: CostRun | null,
  data: CostData,
) {
  const lines: CostLine[] = [];
  const problems: CostProblem[] = [];
  const from = period.startsOn > month ? period.startsOn : month;
  const to = period.endsOn < monthEnd(month) ? period.endsOn : monthEnd(month);
  const leads = data.leads.filter((l) => l.projectId === period.projectId);
  const here = new Set(
    leads
      .filter((l) => overlap(l.validFrom, l.lastDay, from, to))
      .map((l) => l.employeeId),
  );
  if (!run) {
    if (here.size > 0) problems.push({ code: 'MONTH_NOT_CALCULATED', month });
    return { lines, problems };
  }
  const siblings = data.periods.filter(
    (p) =>
      p.projectId === period.projectId &&
      overlap(p.startsOn, p.endsOn, month, monthEnd(month)),
  );
  for (const salary of run.salaries) {
    if (!salary.projectIds.includes(period.projectId)) continue;
    const { employeeId } = salary;
    const ref = { month, employeeId };
    const assigned = leads.filter(
      (l) =>
        l.employeeId === employeeId &&
        overlap(l.validFrom, l.lastDay, month, monthEnd(month)),
    );
    // Периоды месяца, в которых тимлид участвовал; назначение удалено — все периоды месяца
    const shared = assigned.length
      ? siblings.filter((p) =>
          assigned.some((l) =>
            overlap(
              l.validFrom > month ? l.validFrom : month,
              l.lastDay !== null && l.lastDay < monthEnd(month)
                ? l.lastDay
                : monthEnd(month),
              p.startsOn,
              p.endsOn,
            ),
          ),
        )
      : siblings;
    if (!shared.some((p) => p.id === period.id)) continue;
    if (shared.length > 1) {
      problems.push({ code: 'SALARY_SPLIT_RULE_MISSING', ...ref });
      continue;
    }
    if (salary.issue) {
      problems.push({
        code: 'LINES_NEED_REVIEW',
        ...ref,
        issue: salary.issue,
      });
      continue;
    }
    const plannedProjects = data.plannedProjects(employeeId, month);
    if (!plannedProjects) {
      problems.push({ code: 'SALARY_BASE_MISSING', ...ref });
      continue;
    }
    lines.push({
      kind: 'SALARY',
      ...ref,
      amount: new MoneyDecimal(salary.amount).div(plannedProjects).toString(),
      confirmed: run.locked,
      runId: run.id,
      salary: {
        amount: salary.amount,
        plannedProjects,
        projectCount: salary.projectIds.length,
      },
    });
  }
  return { lines, problems };
}

/**
 * Проектные поправки: период — тот, на который приходится целевой месяц; поздняя поправка
 * после окончания проекта относится к последнему начавшемуся периоду.
 */
function adjustmentLines(
  period: PeriodSpan,
  runOf: ReadonlyMap<BusinessDate, CostRun>,
  data: CostData,
) {
  const lines: CostLine[] = [];
  const problems: CostProblem[] = [];
  const siblings = data.periods
    .filter((p) => p.projectId === period.projectId)
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
  for (const a of data.adjustments) {
    if (a.projectId !== period.projectId) continue;
    const run = runOf.get(a.month) ?? null;
    // Расчёт ещё не учёл новую поправку: показываем одну версию, а не смесь
    if (run && !run.adjustmentIds.has(a.id)) continue;
    const inMonth = siblings.filter((p) =>
      overlap(p.startsOn, p.endsOn, a.month, monthEnd(a.month)),
    );
    const targets = inMonth.length
      ? inMonth
      : siblings.filter((p) => p.startsOn <= monthEnd(a.month)).slice(-1);
    if (!targets.some((p) => p.id === period.id)) continue;
    if (targets.length > 1) {
      problems.push({
        code: 'ADJUSTMENT_PERIOD_AMBIGUOUS',
        month: a.month,
        employeeId: a.employeeId,
      });
      continue;
    }
    lines.push({
      kind: 'ADJUSTMENT',
      month: a.month,
      employeeId: a.employeeId,
      adjustmentId: a.id,
      amount:
        a.kind === 'PENALTY'
          ? new MoneyDecimal(a.amount).neg().toString()
          : a.amount,
      confirmed: run?.locked ?? false,
      runId: run?.id ?? null,
    });
  }
  return { lines, problems };
}

function unique(problems: readonly CostProblem[]) {
  const seen = new Set<string>();
  return problems.filter((p) => {
    const key = JSON.stringify(p);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
