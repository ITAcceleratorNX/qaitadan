import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import type { AccrualLine } from './accrual-line';
import { projectRateLine, type ProjectRateTerm } from './project-rate-line';
import { salaryLine, type SalaryTerm } from './salary-line';
import { lastDayOfMonth } from './work-calendar';

/** Договорный период проекта; даты включительно. */
export interface ContractPeriod {
  readonly id: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** Всё, что расчёт месяца читает из других модулей (ADR-29 D1). */
export interface MonthSources {
  readonly month: BusinessDate;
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
    readonly term: ProjectRateTerm | null;
    readonly termsChanged: boolean;
    /** Начало отрезка условий, по которому считается ставка. */
    readonly segmentFrom: BusinessDate;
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
  /** Начало отрезка условий — только у ставки за проект (ADR-36). */
  readonly segmentFrom: BusinessDate | null;
}

/**
 * Оклады и ставки за проект (ТЗ финансов §5–§6). Сдельные строки создаёт приёмка,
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
        segmentFrom: null,
      });
  }
  for (const assignment of sources.assignments) {
    const periods = assignment.periods
      .filter((period) => period.startsOn <= last && period.endsOn >= month)
      .sort((a, b) => a.startsOn.localeCompare(b.startsOn));
    // Строка месяца одна: при пролонгации в середине месяца она относится к новому периоду
    const latest = periods.at(-1);
    if (!latest) continue;
    const line = projectRateLine({
      month,
      assignment,
      periods,
      term: assignment.term,
      termsChanged: assignment.termsChanged,
    });
    if (line)
      lines.push({
        line,
        employeeId: assignment.employeeId,
        projectId: assignment.projectId,
        projectPeriodId: latest.id,
        assignmentId: assignment.id,
        paymentTermId: assignment.term?.id ?? null,
        segmentFrom: assignment.segmentFrom,
      });
  }
  return lines;
}
