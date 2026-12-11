import type { BusinessDate } from '../../../platform/time/business-date';
import type { MonthSources } from '../domain/accruals/month-calculation';
import type { StoredMonthLine } from '../domain/accruals/month-preview';
import type { AccrualPeriodState } from './accrual-store';

export interface PeriodRow {
  readonly month: BusinessDate;
  readonly status: AccrualPeriodState;
  readonly version: number;
  readonly confirmedById: string | null;
  readonly confirmedAt: Date | null;
  readonly closedById: string | null;
  readonly closedAt: Date | null;
  readonly reopenReason: string | null;
}

/** Что мешает подтвердить месяц (ADR-29 D4). */
export interface MonthReadiness {
  readonly needsReview: number;
  readonly basisNotConfirmed: number;
}

export type PeriodChange =
  | {
      readonly status: 'CONFIRMED';
      readonly confirmedById: string;
      readonly confirmedAt: Date;
    }
  | { readonly status: 'OPEN'; readonly reopenReason: string }
  | {
      readonly status: 'CLOSED';
      readonly closedById: string;
      readonly closedAt: Date;
    };

/** Расчётный месяц и его строки окладов и проектных ставок. */
export abstract class AccrualPeriodStore {
  /** Источники расчёта: окладные условия, назначения с периодами, календарь месяца. */
  abstract sources(month: BusinessDate): Promise<MonthSources>;
  /** Создаёт месяц, если его нет, и блокирует FOR UPDATE: расчёт и подтверждение по очереди. */
  abstract lock(month: BusinessDate): Promise<PeriodRow>;
  abstract monthLines(month: BusinessDate): Promise<StoredMonthLine[]>;
  /** Имена сотрудников строк предпросмотра: экран показывает людей, а не id. */
  abstract employeeNames(
    items: readonly {
      readonly calculated?: { readonly employeeId: string } | null;
      readonly stored?: { readonly employeeId: string } | null;
    }[],
  ): Promise<ReadonlyMap<string, string>>;
  abstract readiness(month: BusinessDate): Promise<MonthReadiness>;
  /** Утверждает все черновики месяца; возвращает id утверждённых строк. */
  abstract approveDrafts(
    month: BusinessDate,
    actorUserId: string,
    at: Date,
  ): Promise<string[]>;
  abstract cancel(id: string): Promise<void>;
  abstract change(
    month: BusinessDate,
    change: PeriodChange,
  ): Promise<PeriodRow>;
}
