import type { BusinessDate } from '../../../../platform/time/business-date';
import type {
  RegistryEntry,
  StatementSource,
} from '../../domain/payroll-statement';

/** Расчёт, из которого собирается ведомость. */
export interface StatementRun {
  readonly id: string;
  readonly versionNo: number;
  readonly refreshedAt: Date;
}

/** Что читает сборка ведомости: строки расчёта 3.2, реестр и прошлые переносы. */
export abstract class StatementSources {
  abstract activeRun(
    directionId: string,
    month: BusinessDate,
  ): Promise<StatementRun | null>;
  abstract runLines(runId: string): Promise<{
    readonly lines: StatementSource[];
    /** Внешние исполнители среди получателей. */
    readonly partners: ReadonlySet<string>;
  }>;
  /** Начисления, которые уже утвердила ведомость другого направления: ID → направление. */
  abstract settledElsewhere(
    directionId: string,
    accrualIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
  /** Суммы частей в месяцах после этого, которые зафиксировало закрытие, по ключу части. */
  abstract fixedAmounts(
    directionId: string,
    after: BusinessDate,
  ): Promise<ReadonlyMap<string, string>>;
  abstract registry(
    accrualIds: readonly string[],
  ): Promise<ReadonlyMap<string, RegistryEntry>>;
}
