import type { BusinessDate } from '../../../../platform/time/business-date';
import type {
  ApprovedLine,
  CheckedLine,
  Discrepancy,
} from '../../domain/payroll-statement';
import type { StatementVersionRef } from './statement-registry';

/** Поправка, которая подходит к расхождению: тот же получатель, проект и ровно эта сумма. */
export interface CorrectionCandidate {
  readonly id: string;
  readonly month: BusinessDate;
  readonly amount: string;
  readonly reason: string;
}

export interface NewCorrection {
  readonly statementId: string;
  readonly key: string;
  readonly accrualId: string;
  readonly amount: string;
  readonly actorId: string;
  readonly at: Date;
}

/** Утверждённые суммы, новый расчёт того же месяца и поправки между ними. */
export abstract class CorrectionStore {
  abstract approvedLines(version: StatementVersionRef): Promise<ApprovedLine[]>;
  /** Строки расчёта, которые разошлись с утверждённой суммой, по ключу. */
  abstract divergences(
    runId: string,
  ): Promise<
    ReadonlyMap<string, Pick<CheckedLine, 'diverges' | 'calculatedAmount'>>
  >;
  /** Сумма действующих поправок по ключу строки. */
  abstract corrected(statementId: string): Promise<ReadonlyMap<string, string>>;
  /** Месяцы после указанного, где поправку уже не провести. */
  abstract lockedMonths(
    directionId: string,
    after: BusinessDate,
  ): Promise<ReadonlySet<BusinessDate>>;
  /** Ещё не использованные поправки по ключу расхождения. */
  abstract candidates(
    rows: readonly Discrepancy[],
  ): Promise<ReadonlyMap<string, CorrectionCandidate[]>>;
  abstract add(correction: NewCorrection): Promise<void>;
}
