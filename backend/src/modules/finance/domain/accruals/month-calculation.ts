import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import type { AccrualLine } from './accrual-line';
import { projectRateLine, type ProjectRateTerm } from './project-rate-line';
import { salaryLine, type SalaryTerm } from './salary-line';
import { lastDayOfMonth, type CalendarMonth } from './work-calendar';

/** Договорный период проекта; даты включительно. */
export interface ContractPeriod {
  readonly id: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** Всё, что расчёт месяца читает из других модулей (ADR-29 D1). */
export interface MonthSources {
  readonly month: BusinessDate;
  readonly calendar: CalendarMonth | null;
  /** Окладные условия каждого сотрудника, действующие хотя бы день месяца. */
  readonly salaries: readonly {
    readonly employeeId: string;
    readonly terms: readonly SalaryTerm[];
  }[];
  /** Подтверждённые назначения в проектах, действующие хотя бы день месяца. */
  readonly assignments: readonly {
    readonly id: string;
    readonly employeeId: string;
    readonly projectId: string;
    readonly validFrom: BusinessDate;
    readonly validTo: BusinessDate | null;
    readonly replacement: boolean;
    readonly term: ProjectRateTerm | null;
    /** Договорные периоды проекта, пересекающие месяц. */
    readonly periods: readonly ContractPeriod[];
  }[];
}

/** Строка месяца с привязками для записи. */
export interface MonthLine {
  readonly line: AccrualLine;
  readonly employeeId: string;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly paymentTermId: string | null;
}

/**
 * Договорное покрытие месяца: начало первого и конец последнего периода. Строка относится
 * к периоду, который начался последним, — при пролонгации в середине месяца это новый.
 */
function coverage(periods: readonly ContractPeriod[]) {
  const sorted = [...periods].sort((a, b) =>
    a.startsOn.localeCompare(b.startsOn),
  );
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (!first || !last) return null;
  const endsOn = sorted
    .map((period) => period.endsOn)
    .reduce((a, b) => (a > b ? a : b));
  return { period: last, startsOn: first.startsOn, endsOn };
}

/**
 * Оклады и месячные ставки за проект (ТЗ финансов §5–§6). Сдельные строки создаёт приёмка,
 * здесь их нет. Оклад не делится между проектами: одна строка на сотрудника.
 */
export function calculateMonth(sources: MonthSources): MonthLine[] {
  const month = firstDayOfMonth(sources.month);
  const last = lastDayOfMonth(month);
  const lines: MonthLine[] = [];
  for (const { employeeId, terms } of sources.salaries) {
    const line = salaryLine({ employeeId, month, terms });
    if (line)
      lines.push({
        line,
        employeeId,
        projectId: null,
        projectPeriodId: null,
        assignmentId: null,
        paymentTermId: terms[0]?.id ?? null,
      });
  }
  for (const assignment of sources.assignments) {
    const covered = coverage(
      assignment.periods.filter(
        (period) => period.startsOn <= last && period.endsOn >= month,
      ),
    );
    if (!covered) continue;
    const line = projectRateLine({
      month,
      assignment,
      period: { startsOn: covered.startsOn, endsOn: covered.endsOn },
      term: assignment.term,
      calendar: sources.calendar,
    });
    if (line)
      lines.push({
        line,
        employeeId: assignment.employeeId,
        projectId: assignment.projectId,
        projectPeriodId: covered.period.id,
        assignmentId: assignment.id,
        paymentTermId: assignment.term?.id ?? null,
      });
  }
  return lines;
}
