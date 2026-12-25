import type { AccessContext, Permission } from '../../../access/policy';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { DocumentDeal, ContractSnapshot } from '../../documents';
import type { PeriodDates, AssignmentEnd } from '../domain/project-policy';
import type {
  ProjectFields,
  ProjectUpdate,
  ProjectFilter,
  ProjectRecord,
  PeriodRecord,
  ScopeItemRecord,
  AssignmentRecord,
  AssignmentWithoutTerm,
  EmployeeLoad,
  NewAssignment,
  ProlongationFields,
} from './project.types';
export abstract class ProjectRepository {
  abstract list(
    access: AccessContext,
    filter: ProjectFilter,
  ): Promise<Page<ProjectRecord>>;
  abstract responsibles(
    access: AccessContext,
  ): Promise<{ id: string; fullName: string }[]>;
  abstract get(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<ProjectRecord>;
  /** Проект сделки без проверки области: только для идемпотентного запуска. */
  abstract idForDeal(dealId: string): Promise<string | null>;
  abstract claim(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ): Promise<void>;
  abstract create(
    actorId: string,
    deal: DocumentDeal,
    contractId: string,
    fields: ProjectFields,
  ): Promise<{ id: string }>;
  abstract update(
    actorId: string,
    id: string,
    fields: ProjectUpdate,
  ): Promise<void>;
  abstract periods(
    access: AccessContext,
    projectId: string,
    page: PageRequest,
  ): Promise<Page<PeriodRecord>>;
  abstract period(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<PeriodRecord>;
  abstract claimPeriod(id: string, version: number): Promise<void>;
  abstract createPeriod(
    actorId: string,
    project: ProjectRecord,
    dates: PeriodDates,
    leadDays: number,
    source: ContractSnapshot | PeriodRecord,
    previousId?: string,
  ): Promise<PeriodRecord>;
  abstract updatePeriod(
    actorId: string,
    id: string,
    dates: PeriodDates,
    leadDays: number,
  ): Promise<PeriodRecord>;
  abstract decidePeriod(
    actorId: string,
    id: string,
    decision: ProlongationFields,
    at: Date,
  ): Promise<PeriodRecord>;
  abstract scopeItems(
    access: AccessContext,
    projectId: string,
    page: PageRequest,
    periodId?: string,
  ): Promise<Page<ScopeItemRecord>>;
  abstract assignment(
    access: AccessContext,
    id: string,
    permission: Permission,
  ): Promise<AssignmentRecord>;
  abstract claimAssignment(id: string, version: number): Promise<void>;
  abstract assignments(
    access: AccessContext,
    projectId: string | null,
    dealId: string | null,
    page: PageRequest,
  ): Promise<Page<AssignmentRecord>>;
  abstract loads(
    access: AccessContext,
    employeeIds: readonly string[],
  ): Promise<Map<string, EmployeeLoad>>;
  abstract createAssignment(
    actorId: string,
    fields: NewAssignment,
  ): Promise<AssignmentRecord>;
  abstract closeAssignment(
    id: string,
    endsOn: string,
    reason: AssignmentEnd,
    comment?: string | null,
  ): Promise<AssignmentRecord>;
  /** Условия с даты: прежний отрезок заканчивается накануне. */
  abstract addTermSegment(
    assignment: AssignmentRecord,
    paymentTermId: string | null,
    validFrom: string,
  ): Promise<AssignmentRecord>;
  /** Исправляет условия последнего отрезка. */
  abstract setPaymentTerm(
    id: string,
    paymentTermId: string | null,
  ): Promise<AssignmentRecord>;
  /** Блокирует открытые назначения сотрудника без условий оплаты. */
  abstract lockWithoutTerm(employeeId: string): Promise<void>;
  /** Те же назначения в проектах, где читатель вправе менять ставки (кроме оплаты AdWave). */
  abstract withoutTerm(
    access: AccessContext,
    employeeId: string,
  ): Promise<AssignmentWithoutTerm[]>;
  abstract preliminary(dealId: string): Promise<AssignmentRecord[]>;
  /** Действующих кандидатов подбора по каждой сделке. */
  abstract preliminaryCounts(
    dealIds: readonly string[],
  ): Promise<Map<string, number>>;
  abstract setReplacement(
    id: string,
    replacementId: string,
  ): Promise<AssignmentRecord>;
  abstract isOwner(
    access: AccessContext,
    projectId: string,
    roleId: string,
  ): Promise<boolean>;
  abstract ownLeadAssignment(
    access: AccessContext,
    projectId: string,
  ): Promise<boolean>;
}
