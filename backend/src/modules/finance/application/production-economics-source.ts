import type { BusinessDate } from '../../../platform/time/business-date';
import type {
  PlanTeamLine,
  ProjectCostData,
} from '../domain/production-economics';
import type { AccrualPeriodState } from './accrual-store';

export interface ProductionPeriodRef {
  readonly id: string;
  readonly projectId: string;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** Затраты проекта без признаков месяца: их добавляет сверка с расчётом 3.2. */
export type StoredProjectCosts = Omit<
  ProjectCostData,
  'missing' | 'adminSalaries'
>;

/** Строка начисления целиком: подробности показываются только с правом на основания. */
export interface CostDetail {
  readonly quantity: string | null;
  readonly unitRate: string | null;
  readonly comment: string | null;
  readonly taskId: string | null;
}

/** Начисления, назначения и план Production для экономики периодов (ТЗ 3.4 §2). */
export abstract class ProductionEconomicsSources {
  /** По проектам: периоды, команда, строки проекта и оклады участников. */
  abstract costs(
    refs: readonly ProductionPeriodRef[],
  ): Promise<ReadonlyMap<string, StoredProjectCosts>>;
  /** Строки команды закреплённых планов — по расчёту. */
  abstract planLines(
    calculationIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly PlanTeamLine[]>>;
  /** Месячные суммы сотрудников в административных расходах — по версии профиля. */
  abstract adminSalaries(
    parameterSetIds: readonly string[],
  ): Promise<ReadonlyMap<string, ReadonlyMap<string, string>>>;
  abstract monthStatuses(
    months: readonly BusinessDate[],
  ): Promise<ReadonlyMap<BusinessDate, AccrualPeriodState>>;
  abstract details(
    accrualIds: readonly string[],
  ): Promise<ReadonlyMap<string, CostDetail>>;
  abstract roleNames(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
  /** Направления с общей оплатой: AdWave считает свой отчёт. */
  abstract directions(
    id?: string,
  ): Promise<readonly { readonly id: string; readonly name: string }[]>;
  /** Начисления без проекта за месяцы отчёта: ни одному проекту не приписываются. */
  abstract unlinked(
    from: BusinessDate,
    to: BusinessDate,
  ): Promise<{ readonly count: number; readonly amount: string }>;
}
