import type { BusinessDate } from '../../../platform/time/business-date';
import type { LineInKzt } from '../domain/accruals/accrual-line';
import type { PieceTerm } from '../domain/accruals/piece-line';

/** Приёмка и её снимок условий: всё, что нужно сдельной строке (ADR-28 D4, ADR-29 D2). */
export interface PieceSource {
  readonly acceptanceId: string;
  readonly employeeId: string;
  readonly projectId: string | null;
  /** Работу проекта с оплатой AdWave сдельно не начисляют: там только условия AdWave */
  readonly adwavePay: boolean;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly acceptedOn: BusinessDate;
  readonly workUnitId: string | null;
  readonly volume: string;
  readonly items: readonly {
    readonly position: number;
    readonly durationSeconds: number | null;
  }[];
  /** Закреплённые в назначении условия на момент приёмки; null — «Не согласована». */
  readonly term: PieceTerm | null;
}

/** Рассчитанная строка и её привязки — то, что записывается в `accruals`. */
export interface CalculatedAccrual extends LineInKzt {
  readonly employeeId: string;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly paymentTermId: string | null;
  readonly taskAcceptanceId: string | null;
  readonly segmentFrom: BusinessDate | null;
  /** Номер ролика; null — строка не за отдельную единицу. */
  readonly unitNo: number | null;
  readonly actorUserId: string;
}

/** Строка начисления для журнала: сотрудник — только id (§12.4 плана). */
export interface StoredAccrual {
  readonly id: string;
  readonly kind: string;
  readonly status: string;
  readonly employeeId: string;
  readonly taskAcceptanceId: string | null;
  readonly accrualMonth: BusinessDate;
  readonly currency: string;
  readonly amount: string | null;
  readonly amountKzt: string | null;
  readonly blockerCode: string | null;
  readonly basisConfirmedAt: Date | null;
  readonly version: number;
}

export type AccrualPeriodState = 'OPEN' | 'CONFIRMED' | 'CLOSED';

/** Хранилище начислений для расчёта: чтение источников и запись по ключу идемпотентности. */
export abstract class AccrualStore {
  abstract pieceSource(acceptanceId: string): Promise<PieceSource | null>;
  /**
   * Создаёт расчётный месяц, если его нет, и берёт его строку FOR SHARE: приёмки идут
   * параллельно, а подтверждение и пересчёт месяца ждут их (ADR-29 D5).
   */
  abstract lockMonth(month: BusinessDate): Promise<AccrualPeriodState>;
  abstract findByKey(idempotencyKey: string): Promise<StoredAccrual | null>;
  abstract create(row: CalculatedAccrual): Promise<StoredAccrual>;
  abstract findById(id: string): Promise<StoredAccrual | null>;
  /** `claimVersion()`: первая операция правки строки (§11.7 плана). */
  abstract claim(id: string, version: number): Promise<void>;
  /** Отметка подтверждения основания проектной ставки: автор и время. */
  abstract confirmBasis(
    id: string,
    actorUserId: string,
    at: Date,
  ): Promise<StoredAccrual>;
  /**
   * Пересчёт черновика или строки «Требует уточнения» с тем же ключом. `keepBasis` — сумма и
   * условия прежние, обновляется только расшифровка: подтверждение основания остаётся.
   */
  abstract recalculate(
    id: string,
    row: CalculatedAccrual,
    options?: { readonly keepBasis: boolean },
  ): Promise<StoredAccrual>;
  abstract cancel(id: string): Promise<StoredAccrual>;
}
