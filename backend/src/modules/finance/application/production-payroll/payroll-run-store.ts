import type { BusinessDate } from '../../../../platform/time/business-date';
import type { RunLine } from '../../domain/production-payroll';

export type RunTrigger = 'MANUAL' | 'AUTO';
/** OPEN — месяц считается; PERIOD — подтверждён по компании; STATEMENT — утверждена ведомость. */
export type MonthLock = 'OPEN' | 'PERIOD' | 'STATEMENT';

/** Действующая версия расчёта месяца. */
export interface ActiveRun {
  readonly id: string;
  readonly month: BusinessDate;
  readonly versionNo: number;
  readonly resultHash: string;
}

export interface NewRun {
  readonly directionId: string;
  readonly month: BusinessDate;
  readonly versionNo: number;
  readonly trigger: RunTrigger;
  readonly rulesVersionId: string | null;
  readonly resultHash: string;
  readonly recipientCount: number;
  readonly issueCount: number;
  readonly awaitingCount: number;
  readonly actorId: string;
  readonly at: Date;
  readonly lines: readonly (RunLine & { readonly hash: string })[];
}

/** Версии расчёта и очередь изменений направления. */
export abstract class PayrollRunStore {
  /** Запуски направления идут по одному (ADR-36 п. 10). Держится до конца транзакции. */
  abstract lockDirection(directionId: string): Promise<void>;
  /** Необработанные изменения, уже видимые этой транзакции. */
  abstract pendingChanges(directionId: string): Promise<string[]>;
  abstract completeChanges(ids: readonly string[], at: Date): Promise<void>;
  abstract activeRuns(directionId: string): Promise<ActiveRun[]>;
  /**
   * Создаёт недостающие месяцы и блокирует все по порядку: подтверждение месяца и приёмки
   * ждут расчёт, а два расчёта не блокируют друг друга накрест.
   */
  abstract lockMonths(
    directionId: string,
    months: readonly BusinessDate[],
  ): Promise<ReadonlyMap<BusinessDate, MonthLock>>;
  /** Результат прежний: отмечается только время проверки. */
  abstract confirm(id: string, at: Date): Promise<void>;
  /** Новая версия вместо действующей; прежняя остаётся в истории. */
  abstract replace(previousId: string | null, run: NewRun): Promise<string>;
}
