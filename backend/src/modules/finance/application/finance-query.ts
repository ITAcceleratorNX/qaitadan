import type { PageRequest, Page } from '../../../platform/http/page';
import type { AccessContext } from '../../../access/policy';
import type { EnumCode } from '../../directory';
import type { PeriodRow } from './accrual-period-store';
/** Фильтры реестра: только по видимым полям строки (§6 плана ТЗ №1). */
export interface AccrualFilter {
  readonly projectId?: string;
  readonly projectPeriodId?: string;
  readonly directionId?: string;
  readonly employeeId?: string;
  readonly accrualMonth?: string;
  readonly kind?: EnumCode<'accrualKind'>;
  readonly status?: EnumCode<'accrualStatus'>;
  /** Поиск по ФИО сотрудника и названию проекта */
  readonly q?: string;
}
export interface FinanceFilter extends AccrualFilter, PageRequest {}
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
  readonly employeeName: string;
  readonly projectId: string | null;
  readonly projectName: string | null;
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
/** Итог реестра по выбранной области: тот же `where`, что у страницы (ADR-29 D8). */
export interface AccrualTotalsView {
  readonly count: number;
  readonly byStatus: readonly {
    readonly status: string;
    readonly count: number;
    readonly amountKzt: string;
  }[];
}
/** Детализация: основание и расчёт — только с правом на основания. */
export interface AccrualCalculationView {
  readonly assignmentId: string | null;
  readonly quantity: string | null;
  readonly unitRate: string | null;
  readonly factor: string | null;
  readonly workingDays: number | null;
  readonly monthWorkingDays: number | null;
  readonly breakdown: unknown;
  readonly formulaVersion: string | null;
  readonly comment: string | null;
  readonly basisConfirmedById: string | null;
  readonly basisConfirmedAt: Date | null;
  readonly approvedById: string | null;
  readonly approvedAt: Date | null;
}
export interface AccrualHistoryEntry {
  readonly id: string;
  readonly occurredAt: Date;
  readonly action: string;
  readonly actorUserId: string | null;
  readonly reason: string | null;
  readonly changes: unknown;
}
export interface AccrualDetailView extends AccrualView {
  /** Корректировки этой строки, видимые пользователю. */
  readonly adjustments: readonly AccrualView[];
  /** Исходная сумма + неотменённые корректировки; null — суммы нет. */
  readonly adjustedAmount: string | null;
  readonly calculation?: AccrualCalculationView;
  readonly history?: readonly AccrualHistoryEntry[];
}
/** Сводка для аналитики (Dev 2): месяц × направление × вид × статус. */
export interface AccrualSummaryFilter extends PageRequest {
  readonly monthFrom?: string;
  readonly monthTo?: string;
}
export interface AccrualSummaryRow {
  readonly accrualMonth: string;
  /** null — строка без проекта (оклад, ручное начисление). */
  readonly directionId: string | null;
  readonly kind: string;
  readonly status: string;
  readonly count: number;
  readonly amountKzt: string;
}
/** Начисления сотрудника по месяцам, проектам, видам и статусам. */
export interface EmployeeAccrualGroup {
  readonly accrualMonth: string;
  readonly projectId: string | null;
  readonly projectName: string | null;
  readonly kind: string;
  readonly status: string;
  readonly count: number;
  readonly amountKzt: string;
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
  abstract accrual(
    access: AccessContext,
    id: string,
  ): Promise<AccrualDetailView>;
  abstract accrualTotals(
    access: AccessContext,
    filter: AccrualFilter,
  ): Promise<AccrualTotalsView>;
  abstract accrualSummary(
    access: AccessContext,
    filter: AccrualSummaryFilter,
  ): Promise<Page<AccrualSummaryRow>>;
  abstract employeeAccruals(
    access: AccessContext,
    employeeId: string,
    filter: PageRequest,
  ): Promise<Page<EmployeeAccrualGroup>>;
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
