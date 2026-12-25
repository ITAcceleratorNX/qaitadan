import type { PageRequest } from '../../../platform/http/page';
import type { ProjectRules } from '../../directory';
import type { TermSegment } from '../../finance';
import type {
  ProjectStatus,
  AssignmentEnd,
  PeriodDates,
} from '../domain/project-policy';
export interface ProjectFields {
  readonly name?: string;
  readonly description?: string | null;
  readonly responsibleUserId?: string | null;
}
/** Оценка сложности: уровень справочника направления; null — «Не определена». */
export interface ComplexityFields {
  readonly complexityLevelId: string | null;
  readonly comment?: string | null;
}
/** Решение по кандидатам из подбора на этапе договора (ADR-27). */
export interface TeamDecision {
  readonly accept?: readonly string[];
  readonly reject?: readonly string[];
}
/** Всё, что меняет запись проекта, кроме происхождения. */
export interface ProjectUpdate extends ProjectFields {
  readonly status?: ProjectStatus;
  readonly handedOverAt?: Date;
  readonly launchedAt?: Date;
  readonly closedAt?: Date;
  readonly teamConfirmedAt?: Date;
  readonly teamConfirmedById?: string;
  readonly complexityLevelId?: string | null;
  readonly complexityComment?: string | null;
  readonly complexityAssessedAt?: Date | null;
  readonly complexityAssessedById?: string | null;
}
export interface TeamMember {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly roleName: string;
}
export interface TeamSummary {
  readonly count: number;
  readonly members: readonly TeamMember[];
}
export interface CreateProject extends ProjectFields {
  readonly startsOn?: string;
  readonly endsOn?: string;
}
export interface ProjectFilter extends PageRequest {
  readonly q?: string;
  readonly directionId?: string;
  readonly status?: ProjectStatus;
  readonly responsibleUserId?: string;
}
export interface ProjectRecord {
  readonly id: string;
  readonly clientId: string;
  readonly clientName: string;
  readonly dealId: string;
  readonly directionId: string;
  readonly contractId: string | null;
  readonly name: string;
  readonly code: string | null;
  readonly description: string | null;
  readonly status: ProjectStatus;
  readonly responsibleUserId: string | null;
  readonly complexityLevelId: string | null;
  readonly complexityName: string | null;
  readonly responsibleName: string | null;
  readonly complexityComment: string | null;
  readonly complexityAssessedAt: Date | null;
  readonly complexityAssessedById: string | null;
  readonly teamConfirmedAt: Date | null;
  readonly teamConfirmedById: string | null;
  /** Проведена ли стратсессия: факт для перехода в работу */
  readonly strategySessionHeld: boolean;
  /** Пункт «Стратсессия» (D8); null — не требуется или ответственного ещё нет */
  readonly strategySession: {
    readonly status: 'REQUIRED' | 'SCHEDULED' | 'HELD';
    readonly ownerUserId: string;
    readonly eventId: string | null;
    readonly heldAt: Date | null;
    readonly heldById: string | null;
  } | null;
  /** Действующий подтверждённый состав на бизнес-дату запроса */
  readonly team: TeamSummary;
  readonly startDate: string | null;
  readonly endDate: string | null;
  readonly handedOverAt: Date | null;
  readonly launchedAt: Date | null;
  readonly closedAt: Date | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly assigned: boolean;
  readonly rules: ProjectRules;
  readonly latestPeriod: PeriodRecord | null;
}
export interface ScopeItemRecord {
  readonly completedVolume: string;
  readonly id: string;
  readonly projectId: string;
  readonly projectPeriodId: string;
  readonly contractItemId: string | null;
  readonly serviceId: string | null;
  readonly packageId: string | null;
  readonly nameSnapshot: string;
  readonly billingType: 'MONTHLY' | 'ONE_TIME';
  readonly workUnitId: string | null;
  readonly plannedVolume: string | null;
  readonly ownVolume?: string | null;
  /** Пик одновременно распределённого объёма; показывается тем, кто видит весь объём */
  readonly allocatedVolume?: string;
  readonly unallocatedVolume?: string | null;
  readonly quantity: string;
  readonly unitPrice: string;
  readonly totalPrice: string;
}
export interface PeriodRecord extends PeriodDates {
  readonly id: string;
  readonly projectId: string;
  readonly dealId: string;
  readonly seqNo: number;
  readonly prolongationDueOn: string;
  readonly contractVersionId: string | null;
  readonly status: 'PLANNED' | 'ACTIVE' | 'COMPLETED';
  readonly prolongationResult:
    'PENDING' | 'EXTENDED' | 'NOT_EXTENDED' | 'NOT_APPLICABLE';
  readonly refusalReasonId: string | null;
  readonly refusalComment: string | null;
  readonly decidedById: string | null;
  readonly decidedAt: Date | null;
  readonly previousPeriodId: string | null;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly periodLength: number | null;
  readonly periodUnit: 'MONTH' | 'DAY' | null;
  readonly currency: string;
  readonly fxRate: string | null;
  readonly fxRateDate: string | null;
  /** Согласованная сумма версии договора периода в её валюте */
  readonly amount: string | null;
  readonly items: readonly ScopeItemRecord[];
  readonly allocations: readonly ScopeLink[];
}
export interface AssignmentRecord {
  readonly id: string;
  readonly projectId: string | null;
  readonly dealId: string | null;
  readonly employeeId: string;
  readonly employeeName: string;
  readonly managerUserId: string | null;
  readonly projectRoleId: string;
  readonly roleCode: string;
  readonly roleName: string;
  readonly stage: 'PRELIMINARY' | 'CONFIRMED';
  readonly validFrom: string;
  readonly validTo: string | null;
  readonly endReason: AssignmentEnd | null;
  /** Причина замены или снятия */
  readonly endComment: string | null;
  /** Условия последнего отрезка; показываются только при compensation.read */
  readonly paymentTermId: string | null;
  /** Отрезки условий по дате начала (ADR-35 п. 4) */
  readonly termSegments: readonly TermSegment[];
  readonly replacedByAssignmentId: string | null;
  readonly sourceAssignmentId: string | null;
  /** Из какого назначения передано участие (ТЗ 2.1 §5) */
  readonly transferSourceId: string | null;
  /** Доля участия в роли, %, строкой */
  readonly sharePercent: string;
  readonly assignedById: string | null;
  readonly version: number;
}
export interface AssignmentFields {
  readonly employeeId: string;
  readonly projectRoleId: string;
  readonly validFrom?: string;
  readonly validTo?: string | null;
  /** Доля участия, %; по умолчанию 100 */
  readonly sharePercent?: string;
}
/** Передача участия (ТЗ 2.1 §5): вся доля или её часть с даты. */
export interface TransferFields {
  readonly employeeId: string;
  readonly validFrom: string;
  readonly sharePercent: string;
  readonly comment: string;
  readonly idempotencyKey: string;
}
/** Текущая занятость сотрудника: все действующие участия и проекты, видимые читателю. */
export interface EmployeeLoad {
  readonly activeProjects: number;
  readonly visibleProjects: readonly { id: string; name: string }[];
}
/** Замена: новый участник и причина (ТЗ проектов §5). */
export interface ReplacementFields extends AssignmentFields {
  readonly comment: string;
}
/** Часть плана позиции, которую получает новый исполнитель при замене. */
export interface ScopeHandover {
  readonly scopeItemId: string;
  readonly plannedVolume: string;
}
/** Выбор условий назначения; без даты исправляется последний отрезок. */
export interface TermChoice {
  readonly paymentTermId: string | null;
  readonly validFrom?: string;
  readonly reason: string;
}
export interface EndFields {
  readonly endsOn?: string;
  readonly reason: 'REMOVED' | 'COMPLETED';
  readonly comment?: string | null;
}
export interface NewAssignment extends AssignmentFields {
  readonly stage: 'PRELIMINARY' | 'CONFIRMED';
  readonly projectId?: string;
  readonly dealId?: string;
  readonly validFrom: string;
  readonly sourceAssignmentId?: string;
  readonly transferSourceId?: string | null;
  readonly paymentTermId?: string | null;
}
export interface ProlongationFields {
  readonly result: 'EXTENDED' | 'NOT_EXTENDED' | 'NOT_APPLICABLE';
  readonly refusalReasonId?: string | null;
  readonly comment?: string | null;
  readonly startsOn?: string;
  readonly endsOn?: string;
  readonly contractVersionId?: string;
}
export interface ScopeLink {
  readonly scopeItemId: string;
  readonly assignmentId: string;
  readonly plannedVolume?: string | null;
}

/** Назначение, в котором ставка ещё не согласована, и область, по которой её подбирают. */
export interface AssignmentWithoutTerm {
  readonly assignment: AssignmentRecord;
  readonly specializationId: string | null;
  readonly directionId: string;
}
