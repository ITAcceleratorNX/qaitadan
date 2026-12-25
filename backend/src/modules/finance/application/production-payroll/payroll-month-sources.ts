import type { BusinessDate } from '../../../../platform/time/business-date';
import type {
  AcceptedWork,
  AdjustmentSource,
  CommissionSource,
  SalaryPeriod,
  SalarySource,
} from '../../domain/production-payroll';
import type { Participation, TermSegment } from '../../domain/term-segments';

/**
 * Что считать: направление Production, всю компанию (предпросмотр месяца и экономика) или
 * оклады тех, кто не состоит ни в одном направлении Production. Направления и «OUTSIDE»
 * вместе дают ровно «ALL».
 */
export type PayrollScope = { readonly directionId: string } | 'ALL' | 'OUTSIDE';

/** Принятая в месяце работа и назначение, условия которого за неё платят. */
export interface AcceptedPiece {
  readonly employeeId: string;
  readonly projectId: string;
  readonly directionId: string;
  readonly work: AcceptedWork;
  /** Условия, закреплённые при приёмке. */
  readonly pinnedTermId: string | null;
  readonly assignment:
    | (Participation & {
        readonly specializationId: string | null;
        readonly terms: readonly TermSegment[];
      })
    | null;
}

export interface SalaryRow extends Pick<
  SalarySource,
  'employeeId' | 'isActive' | 'entered'
> {
  /** Направление, по правилам которого считается неполный месяц; null — начальные правила. */
  readonly directionId: string | null;
  readonly terms: readonly SalaryPeriod[];
}

export interface CommissionRow extends Omit<CommissionSource, 'terms'> {
  readonly directionId: string;
}

/**
 * Источники месяца, которых нет во входных данных участия. Таблицы задач, сделок и договоров
 * читаются только на чтение: импорт этих модулей из Finance дал бы цикл (ADR-29 D1).
 */
export abstract class PayrollMonthSources {
  /** Работы, принятые в этом месяце: договорный период может быть и прошлым. */
  abstract pieces(
    directionId: string | undefined,
    month: BusinessDate,
  ): Promise<AcceptedPiece[]>;
  abstract salaries(
    scope: PayrollScope,
    month: BusinessDate,
  ): Promise<SalaryRow[]>;
  /** Договорные периоды сделок, у менеджера которых есть условия комиссии. */
  abstract commissions(
    directionId: string | undefined,
    month: BusinessDate,
  ): Promise<CommissionRow[]>;
  /** Сумма договора периода в тенге; null — договора или курса нет. */
  abstract contractAmount(projectPeriodId: string): Promise<string | null>;
  /** Части ставок этого месяца, сумму которых закрепило закрытие прошлых: ключ → сумма. */
  abstract carried(
    directionId: string | undefined,
    month: BusinessDate,
  ): Promise<ReadonlyMap<string, string>>;
  /** Поправки к строкам направления и общие поправки его людей. */
  abstract adjustments(
    directionId: string,
    month: BusinessDate,
    employeeIds: readonly string[],
  ): Promise<AdjustmentSource[]>;
}
