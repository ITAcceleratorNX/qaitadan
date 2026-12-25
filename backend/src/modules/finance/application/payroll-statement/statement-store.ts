import type { BusinessDate } from '../../../../platform/time/business-date';
import type { EnumCode } from '../../../directory';
import type { StatementStatus } from '../../domain/payroll-statement';
import type { StatementContent } from './statement-content';

/** Ведомость без содержания: то, что меняют решения. */
export interface StatementHead {
  readonly id: string;
  readonly directionId: string;
  readonly month: BusinessDate;
  readonly status: StatementStatus;
  /** Действующая версия содержания. */
  readonly revision: number;
  /** Номер изменения записи: его присылает экран. */
  readonly version: number;
  readonly runId: string;
  readonly contentHash: string;
}

export interface NewRevision {
  /** null — первая версия: ведомость ещё не создана. */
  readonly statement: StatementHead | null;
  readonly directionId: string;
  readonly month: BusinessDate;
  readonly content: StatementContent;
  readonly actorId: string;
  readonly at: Date;
}

export interface StatementEvent {
  readonly statementId: string;
  readonly revision: number;
  readonly action: EnumCode<'payrollStatementAction'>;
  readonly from: StatementStatus | null;
  readonly to: StatementStatus;
  readonly reason: string | null;
  readonly actorId: string;
  readonly at: Date;
}

/** Запись ведомости. Порядок статусов вместе с приложением держит триггер базы. */
export abstract class StatementStore {
  /** Блокирует ведомость месяца до конца транзакции. */
  abstract lock(
    directionId: string,
    month: BusinessDate,
  ): Promise<StatementHead | null>;
  /** Добавляет версию со строками; прежние остаются. */
  abstract addRevision(
    input: NewRevision,
  ): Promise<{ readonly id: string; readonly revision: number }>;
  abstract addEvent(event: StatementEvent): Promise<void>;
  /** Ведомости направления на проверке, по месяцам. */
  abstract lockOnReview(directionId: string): Promise<StatementHead[]>;
  /** Новый статус; у утверждения и закрытия — автор и время. */
  abstract changeStatus(
    id: string,
    change: {
      readonly to: StatementStatus;
      readonly actorId: string;
      readonly at: Date;
    },
  ): Promise<void>;
  /**
   * Утверждает начисления и закрепляет их за ведомостью. Возвращает только те, что ещё ни за
   * какой не закреплены: сколько их должно быть, знает вызывающий.
   */
  abstract approveAccruals(
    statementId: string,
    accrualIds: readonly string[],
    by: { readonly actorId: string; readonly at: Date },
  ): Promise<{ readonly id: string; readonly from: string }[]>;
}
