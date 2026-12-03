import type { PageRequest, Page } from '../../../platform/http/page';
import type { AccessContext } from '../../../access/policy';
import type { EnumCode } from '../../directory';
export interface FinanceFilter extends PageRequest {
  readonly projectId?: string;
  readonly employeeId?: string;
  readonly accrualMonth?: string;
  readonly kind?: EnumCode<'accrualKind'>;
  readonly status?: EnumCode<'accrualStatus'>;
}
export interface ParametersFilter extends PageRequest {
  readonly directionId?: string;
  readonly status?: EnumCode<'financialParameterStatus'>;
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
  readonly amount: string;
  readonly currency: string;
  readonly fxRate: string | null;
  readonly fxRateDate: string | null;
  readonly amountKzt: string;
  readonly version: number;
  readonly createdAt: Date;
  readonly paymentTermId?: string | null;
  readonly taskAcceptanceId?: string | null;
  readonly reversesAccrualId?: string | null;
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
}
/** Порт чтения. Право на финансовую запись не открывает родительскую карточку. */
export abstract class FinanceQuery {
  abstract accruals(
    access: AccessContext,
    filter: FinanceFilter,
  ): Promise<Page<AccrualView>>;
  abstract accrual(access: AccessContext, id: string): Promise<AccrualView>;
  abstract parameters(
    access: AccessContext,
    filter: ParametersFilter,
  ): Promise<Page<FinancialParametersView>>;
}
