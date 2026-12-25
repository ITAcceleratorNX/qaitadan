import type { BusinessDate } from '../../../../platform/time/business-date';
import type {
  CarryoverPlan,
  CarryoverTarget,
  FutureLine,
  RecordedCarryover,
} from '../../domain/payroll-statement';
import type { StatementVersionRef } from './statement-registry';

/** Остатки ведомости и то, что с ними уже произошло в следующих месяцах. */
export abstract class CarryoverStore {
  abstract futureLines(version: StatementVersionRef): Promise<FutureLine[]>;
  abstract recorded(
    keys: readonly string[],
  ): Promise<ReadonlyMap<string, RecordedCarryover>>;
  /** Целевые ведомости по ключу части; месяца без ведомости здесь нет. */
  abstract targets(
    directionId: string,
    parts: readonly Pick<FutureLine, 'key' | 'workMonth'>[],
  ): Promise<ReadonlyMap<string, CarryoverTarget>>;
  abstract add(
    source: StatementVersionRef & { readonly month: BusinessDate },
    plans: readonly CarryoverPlan[],
    at: Date,
  ): Promise<void>;
  /** Сколько строк выплаты и закреплённых начислений не сходятся один к одному. */
  abstract unsettled(version: StatementVersionRef): Promise<number>;
}
