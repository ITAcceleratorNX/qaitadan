import { ScopeFacts } from './scope-facts.reader';
import { randomUUID } from 'node:crypto';
import { DomainError } from '../../../platform/errors/domain-error';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  addDays,
} from '../../../platform/time/business-date';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import type { ContractSnapshot, DocumentDeal } from '../../documents';
import type {
  ProjectFields,
  ProjectRecord,
  PeriodRecord,
  ProlongationFields,
} from '../application/project.types';
import {
  periodStatus,
  prolongationDate,
  type PeriodDates,
  type ProjectStatus,
} from '../domain/project-policy';
import { PERIOD_INCLUDE, toPeriod } from './project-mapping';
@Injectable()
export class ProjectWriter {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly calendar: BusinessCalendar,
    private readonly facts: ScopeFacts,
  ) {}
  create(
    actorId: string,
    deal: DocumentDeal,
    contractId: string,
    fields: ProjectFields,
  ) {
    if (!deal.directionId) throw new DomainError('PROJECT_DIRECTION_MISMATCH');
    return this.txHost.tx.project.create({
      data: {
        ...fields,
        name: fields.name ?? deal.title,
        dealId: deal.id,
        clientId: deal.clientId,
        directionId: deal.directionId,
        contractId,
        createdById: actorId,
        updatedById: actorId,
      },
      select: { id: true },
    });
  }
  async update(
    actorId: string,
    id: string,
    fields: ProjectFields & {
      status?: ProjectStatus;
      handedOverAt?: Date;
      launchedAt?: Date;
      closedAt?: Date;
    },
  ) {
    await this.txHost.tx.project.update({
      where: { id },
      data: { ...fields, updatedById: actorId },
    });
  }
  async createPeriod(
    actorId: string,
    project: ProjectRecord,
    dates: PeriodDates,
    leadDays: number,
    source: ContractSnapshot | PeriodRecord,
    previousId?: string,
  ) {
    const db = this.txHost.tx;
    const last = await db.projectPeriod.aggregate({
      where: { projectId: project.id },
      _max: { seqNo: true },
    });
    const sourceVersionId =
      'versionNo' in source ? source.id : source.contractVersionId;
    const period = await db.projectPeriod.create({
      data: {
        projectId: project.id,
        dealId: project.dealId,
        seqNo: (last._max.seqNo ?? 0) + 1,
        ...this.dates(dates, leadDays),
        contractVersionId: sourceVersionId,
        previousPeriodId: previousId,
        createdById: actorId,
        updatedById: actorId,
      },
    });
    const items = this.scopeData(
      project.id,
      period.id,
      sourceVersionId,
      source,
    );
    await db.projectScopeItem.createMany({ data: items });
    if ('seqNo' in source)
      await this.copyAllocations(project.id, source, items, dates);
    await this.refreshFrame(project.id);
    return this.facts.period(
      undefined,
      toPeriod(
        await db.projectPeriod.findUniqueOrThrow({
          where: { id: period.id },
          include: PERIOD_INCLUDE,
        }),
      ),
    );
  }
  async updatePeriod(
    actorId: string,
    id: string,
    dates: PeriodDates,
    leadDays: number,
  ) {
    const row = await this.txHost.tx.projectPeriod.update({
      where: { id },
      data: { ...this.dates(dates, leadDays), updatedById: actorId },
      include: PERIOD_INCLUDE,
    });
    await this.refreshFrame(row.projectId);
    return this.facts.period(undefined, toPeriod(row));
  }
  async decidePeriod(
    actorId: string,
    id: string,
    decision: ProlongationFields,
    at: Date,
  ) {
    return this.facts.period(
      undefined,
      toPeriod(
        await this.txHost.tx.projectPeriod.update({
          where: { id },
          data: {
            prolongationResult: decision.result,
            refusalReasonId:
              decision.result === 'NOT_EXTENDED'
                ? decision.refusalReasonId
                : null,
            refusalComment: decision.comment ?? null,
            decidedById: actorId,
            decidedAt: at,
            updatedById: actorId,
          },
          include: PERIOD_INCLUDE,
        }),
      ),
    );
  }
  private scopeData(
    projectId: string,
    periodId: string,
    sourceVersionId: string | null,
    source: ContractSnapshot | PeriodRecord,
  ) {
    return source.items.map((item) => ({
      id: randomUUID(),
      projectId,
      projectPeriodId: periodId,
      contractVersionId: sourceVersionId,
      contractItemId: 'name' in item ? item.id : item.contractItemId,
      nameSnapshot: 'name' in item ? item.name : item.nameSnapshot,
      serviceId: item.serviceId,
      packageId: item.packageId,
      workUnitId: item.workUnitId,
      plannedVolume: 'name' in item ? item.volume : item.plannedVolume,
      billingType: item.billingType,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      totalPrice: item.totalPrice,
    }));
  }
  private async copyAllocations(
    projectId: string,
    source: PeriodRecord,
    items: readonly { id: string }[],
    dates: PeriodDates,
  ) {
    const ids = new Map(
      source.items.flatMap((item, index) =>
        items[index] ? [[item.id, items[index].id] as const] : [],
      ),
    );
    const links = await this.txHost.tx.projectScopeItemAssignment.findMany({
      where: {
        scopeItemId: { in: [...ids.keys()] },
        assignment: {
          validFrom: { lt: businessDateToUtc(addDays(dates.endsOn, 1)) },
          OR: [
            { validTo: null },
            { validTo: { gt: businessDateToUtc(dates.startsOn) } },
          ],
        },
      },
    });
    const data = links.flatMap((link) => {
      const scopeItemId = ids.get(link.scopeItemId);
      return scopeItemId
        ? [
            {
              scopeItemId,
              assignmentId: link.assignmentId,
              projectId,
              plannedVolume: link.plannedVolume,
            },
          ]
        : [];
    });
    if (data.length)
      await this.txHost.tx.projectScopeItemAssignment.createMany({ data });
  }
  private dates(dates: PeriodDates, leadDays: number) {
    return {
      startsOn: businessDateToUtc(dates.startsOn),
      endsOn: businessDateToUtc(dates.endsOn),
      prolongationDueOn: businessDateToUtc(
        prolongationDate(dates.endsOn, leadDays),
      ),
      status: periodStatus(dates, this.calendar.today()),
    };
  }
  private async refreshFrame(projectId: string) {
    const frame = await this.txHost.tx.projectPeriod.aggregate({
      where: { projectId },
      _min: { startsOn: true },
      _max: { endsOn: true },
    });
    await this.txHost.tx.project.update({
      where: { id: projectId },
      data: { startDate: frame._min.startsOn, endDate: frame._max.endsOn },
    });
  }
}
