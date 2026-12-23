import type { BusinessDate } from '../../../../platform/time/business-date';

/**
 * Снимок версии ведомости (ТЗ 2.3–2.4 §6): состав с ID строк, версией запуска, значениями,
 * источниками и итогами. Имена записаны в момент формирования, поэтому смена справочника
 * не меняет историческую выгрузку. Суммы — точные строки расчёта 2.2, без пересчёта.
 */
export interface SnapshotPart {
  readonly month: BusinessDate;
  readonly from: BusinessDate;
  readonly to: BusinessDate;
  readonly days: number;
  readonly periodDays: number;
  readonly sharePercent: string;
  readonly amount: string;
  /** Сумма закреплена переносом закрытого месяца, а не пересчитана */
  readonly carried?: boolean;
}

export interface SnapshotItem {
  readonly periodId: string;
  readonly assignmentId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly projectRoleId: string;
  readonly roleCode: string;
  readonly roleName: string;
  readonly periodStartsOn: BusinessDate;
  readonly periodEndsOn: BusinessDate;
  readonly fullAmount: string;
  readonly rateGrade: string | null;
  readonly sharePercent: string;
  readonly validFrom: BusinessDate;
  readonly lastDay: BusinessDate | null;
  readonly zeroReason: string | null;
  readonly components: readonly {
    readonly code: string;
    readonly amount: string | null;
    readonly zeroReason?: string;
  }[];
  readonly issueCodes: readonly string[];
  readonly parts: readonly SnapshotPart[];
}

export interface SnapshotAdjustment {
  readonly id: string;
  readonly kind: string;
  readonly amount: string;
  readonly reason: string;
  readonly targetMonth: BusinessDate;
  readonly projectId: string | null;
  readonly sourceStatementId: string | null;
}

export interface SnapshotEmployee {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly newParts: string;
  readonly incoming: string;
  readonly openingBalance: string | null;
  readonly salary: string;
  readonly salaryProjectCount: number | null;
  readonly penalties: string;
  readonly adjustments: string;
  readonly monthTotal: string;
  readonly preliminary: string;
  readonly future: readonly { month: BusinessDate; amount: string }[];
  readonly complete: boolean;
  readonly issueCodes: readonly string[];
  readonly items: readonly SnapshotItem[];
  readonly adjustmentRows: readonly SnapshotAdjustment[];
}
