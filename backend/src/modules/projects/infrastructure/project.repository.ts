import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  type Permission,
  ownProjectAssignment,
} from '../../../access/policy';
import { claimVersion } from '../../../platform/records';
import type { PageRequest } from '../../../platform/http/page';
import type { DocumentDeal, ContractSnapshot } from '../../documents';
import type { PeriodDates, AssignmentEnd } from '../domain/project-policy';
import { ProjectRepository } from '../application/project.repository';
import type {
  AssignmentRecord,
  ProjectFields,
  ProjectUpdate,
  ProjectFilter,
  ProjectRecord,
  PeriodRecord,
  NewAssignment,
  ProlongationFields,
} from '../application/project.types';
import { ProjectReader } from './project-reader';
import { ProjectWriter } from './project-writer';
import { AssignmentReader } from './assignment-reader';
import { AssignmentWriter } from './assignment-writer';
import { projectWhere } from './project-scope';
/** Делегаты чтения/записи подключены отдельно: агрегат имеет один порт. */
@Injectable()
export class PrismaProjectRepository extends ProjectRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly reads: ProjectReader,
    private readonly writes: ProjectWriter,
    private readonly assignmentReads: AssignmentReader,
    private readonly assignmentWrites: AssignmentWriter,
  ) {
    super();
  }
  list(access: AccessContext, filter: ProjectFilter) {
    return this.reads.list(access, filter);
  }
  responsibles(access: AccessContext) {
    return this.reads.responsibles(access);
  }
  get(access: AccessContext, id: string, permission: Permission) {
    return this.reads.get(access, id, permission);
  }
  async claim(
    access: AccessContext,
    id: string,
    permission: Permission,
    version?: number,
  ) {
    const db = this.txHost.tx;
    const scope = projectWhere(access, permission);
    await claimVersion(
      {
        updateMany: ({ where, data }) =>
          db.project.updateMany({ where: { AND: [where, scope] }, data }),
        count: ({ where }) =>
          db.project.count({ where: { AND: [where, scope] } }),
      },
      id,
      version,
    );
  }
  create(
    actorId: string,
    deal: DocumentDeal,
    contractId: string,
    fields: ProjectFields,
  ) {
    return this.writes.create(actorId, deal, contractId, fields);
  }
  update(actorId: string, id: string, fields: ProjectUpdate) {
    return this.writes.update(actorId, id, fields);
  }
  periods(access: AccessContext, projectId: string, page: PageRequest) {
    return this.reads.periods(access, projectId, page);
  }
  period(access: AccessContext, id: string, permission: Permission) {
    return this.reads.period(access, id, permission);
  }
  claimPeriod(id: string, version: number) {
    return claimVersion(this.txHost.tx.projectPeriod, id, version);
  }
  createPeriod(
    actorId: string,
    project: ProjectRecord,
    dates: PeriodDates,
    leadDays: number,
    source: ContractSnapshot | PeriodRecord,
    previousId?: string,
  ) {
    return this.writes.createPeriod(
      actorId,
      project,
      dates,
      leadDays,
      source,
      previousId,
    );
  }
  updatePeriod(
    actorId: string,
    id: string,
    dates: PeriodDates,
    leadDays: number,
  ) {
    return this.writes.updatePeriod(actorId, id, dates, leadDays);
  }
  decidePeriod(
    actorId: string,
    id: string,
    decision: ProlongationFields,
    at: Date,
  ) {
    return this.writes.decidePeriod(actorId, id, decision, at);
  }
  scopeItems(
    access: AccessContext,
    projectId: string,
    page: PageRequest,
    periodId?: string,
  ) {
    return this.reads.scopeItems(access, projectId, page, periodId);
  }
  assignment(access: AccessContext, id: string, permission: Permission) {
    return this.assignmentReads.get(access, id, permission);
  }
  claimAssignment(id: string, version: number) {
    return claimVersion(this.txHost.tx.projectAssignment, id, version);
  }
  assignments(
    access: AccessContext,
    projectId: string | null,
    dealId: string | null,
    page: PageRequest,
  ) {
    return this.assignmentReads.list(access, projectId, dealId, page);
  }
  loads(access: AccessContext, employeeIds: readonly string[]) {
    return this.assignmentReads.loads(access, employeeIds);
  }
  createAssignment(actorId: string, fields: NewAssignment) {
    return this.assignmentWrites.create(actorId, fields);
  }
  closeAssignment(
    id: string,
    endsOn: string,
    reason: AssignmentEnd,
    comment?: string | null,
  ) {
    return this.assignmentWrites.close(id, endsOn, reason, comment);
  }
  lockWithoutTerm(employeeId: string) {
    return this.assignmentWrites.lockWithoutTerm(employeeId);
  }
  withoutTerm(access: AccessContext, employeeId: string) {
    return this.assignmentReads.withoutTerm(access, employeeId);
  }
  addTermSegment(
    assignment: AssignmentRecord,
    paymentTermId: string | null,
    validFrom: string,
  ) {
    return this.assignmentWrites.addTermSegment(
      assignment,
      paymentTermId,
      validFrom,
    );
  }
  setPaymentTerm(id: string, paymentTermId: string | null) {
    return this.assignmentWrites.setPaymentTerm(id, paymentTermId);
  }
  async idForDeal(dealId: string) {
    const row = await this.txHost.tx.project.findUnique({
      where: { dealId },
      select: { id: true },
    });
    return row?.id ?? null;
  }
  async preliminaryCounts(dealIds: readonly string[]) {
    const rows = await this.txHost.tx.projectAssignment.groupBy({
      by: ['dealId'],
      where: {
        dealId: { in: [...dealIds] },
        stage: 'PRELIMINARY',
        endReason: null,
      },
      _count: { _all: true },
    });
    return new Map(
      rows.flatMap((row) =>
        row.dealId ? [[row.dealId, row._count._all] as const] : [],
      ),
    );
  }
  preliminary(dealId: string) {
    return this.assignmentWrites.preliminary(dealId);
  }
  ownLeadAssignment(access: AccessContext, projectId: string) {
    return this.assignmentWrites.ownLead(access, projectId);
  }
  async setReplacement(id: string, replacementId: string) {
    return this.assignmentWrites.setReplacement(id, replacementId);
  }
  async isOwner(access: AccessContext, projectId: string, roleId: string) {
    return (
      (await this.txHost.tx.projectAssignment.count({
        where: {
          AND: [
            ownProjectAssignment(access),
            { projectId, projectRoleId: roleId },
          ],
        },
      })) > 0
    );
  }
}
