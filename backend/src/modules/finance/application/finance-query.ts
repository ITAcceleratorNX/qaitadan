import type { PageRequest, Page } from '../../../platform/http/page';
import type { AccessContext } from '../../../access/policy';
import type { EnumCode } from '../../directory';
import type { PeriodRow } from './accrual-period-store';
export interface FinanceFilter extends PageRequest {
  readonly projectId?: string;
  readonly employeeId?: string;
  readonly accrualMonth?: string;
  readonly kind?: EnumCode<'accrualKind'>;
  readonly status?: EnumCode<'accrualStatus'>;
}
export interface ParametersFilter extends PageRequest {
  readonly status?: EnumCode<'financialParameterStatus'>;
  readonly asOf?: string;
}
export interface AccrualBasis {
  readonly scheme: string | null;
  readonly currency: string | null;
  readonly fixedAmount: string | null;
  readonly perProjectAmount: string | null;
  readonly unitRate: string | null;
  readonly workUnitId: string | null;
}
export interface AccrualView {
  readonly id: string;
  readonly employeeId: string;
  readonly projectId: string | null;
  readonly reportingPeriodId: string | null;
  readonly projectPeriodId: string | null;
  readonly kind: string;
  readonly status: string;
  readonly accrualMonth: string;
  /** Нет у строки «Требует уточнения»: сумма не считается без основания (ADR-29). */
  readonly amount: string | null;
  readonly currency: string;
  readonly fxRate: string | null;
  readonly fxRateDate: string | null;
  readonly amountKzt: string | null;
  readonly blockerCode: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly paymentTermId?: string | null;
  readonly taskAcceptanceId?: string | null;
  readonly adjustsAccrualId?: string | null;
  readonly basis?: AccrualBasis | null;
}
export interface FinancialParametersView {
  readonly id: string;
  readonly name: string;
  readonly directionId: string | null;
  readonly versionNo: number;
  readonly version: number;
  readonly status: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string | null;
  readonly plannedProjectsCount: number;
  readonly avgAgencyCheck: string;
  readonly taxRate: string;
  readonly currency: 'KZT';
  readonly plannedRevenue: string;
  readonly monthlyAdminExpenses: string;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly approvedById: string | null;
  readonly approvedAt: Date | null;
}
/** Расчётный месяц и итоги его строк в области доступа пользователя. */
export interface AccrualPeriodView extends PeriodRow {
  /** Строки по виду и статусу: количество и сумма в тенге (без строк без суммы). */
  readonly lines: readonly {
    readonly kind: string;
    readonly status: string;
    readonly count: number;
    readonly amountKzt: string;
  }[];
  /** Строки «Требует уточнения» по причинам. */
  readonly blockers: readonly {
    readonly code: string;
    readonly count: number;
  }[];
}
/** Порт чтения. Право на финансовую запись не открывает родительскую карточку. */
export abstract class FinanceQuery {
  abstract accruals(
    access: AccessContext,
    filter: FinanceFilter,
  ): Promise<Page<AccrualView>>;
  abstract accrual(access: AccessContext, id: string): Promise<AccrualView>;
  abstract periods(
    access: AccessContext,
    filter: PageRequest,
  ): Promise<Page<AccrualPeriodView>>;
  abstract period(
    access: AccessContext,
    month: string,
  ): Promise<AccrualPeriodView>;
  abstract parameters(
    access: AccessContext,
    filter: ParametersFilter,
  ): Promise<Page<FinancialParametersView>>;
  abstract parameter(
    access: AccessContext,
    id: string,
  ): Promise<FinancialParametersView>;
  abstract parameterHistory(
    access: AccessContext,
    id: string,
  ): Promise<FinancialParametersView[]>;
  abstract parameterOnDate(
    access: AccessContext,
    date: string,
  ): Promise<FinancialParametersView>;
}
