import { ScopeAllocationRepository } from '../application/scope-allocation.repository';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import { CatalogSelection } from '../../directory';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import type { ScopeLink } from '../application/project.types';
import { assertAssignmentOpen } from '../domain/project-policy';
import { assertScopeAllocation } from '../domain/scope-allocation';
import { SCOPE_SPAN_SELECT, scopePeriod, scopeSpans } from './scope-spans';
@Injectable()
export class ScopeLinkWriter extends ScopeAllocationRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly catalog: CatalogSelection,
  ) {
    super();
  }
  async execute(projectId: string, link: ScopeLink) {
    const { item, assignment } = await this.load(projectId, link);
    const volume = link.plannedVolume ?? null;
    const spans = (await scopeSpans(this.txHost.tx, [item])).get(item.id) ?? [];
    const previous = spans.find((s) => s.assignmentId === link.assignmentId);
    assertScopeAllocation(
      item.plannedVolume?.toString() ?? null,
      item.workUnitId,
      scopePeriod(item),
      [
        ...spans.filter((s) => s.assignmentId !== link.assignmentId),
        {
          validFrom: utcToBusinessDate(assignment.validFrom),
          validTo: assignment.validTo && utcToBusinessDate(assignment.validTo),
          volume,
          accepted: previous?.accepted,
        },
      ],
    );
    await this.catalog.assertQuantities(
      [{ workUnitId: item.workUnitId, volume }],
      [{ workUnitId: item.workUnitId, volume: previous?.volume }],
    );
    const key = {
      scopeItemId: link.scopeItemId,
      assignmentId: link.assignmentId,
    };
    await this.txHost.tx.projectScopeItemAssignment.upsert({
      where: { scopeItemId_assignmentId: key },
      create: { ...link, projectId, plannedVolume: volume },
      update: { plannedVolume: volume },
    });
    return {
      before: previous ? { ...key, plannedVolume: previous.volume } : null,
      after: { ...link, plannedVolume: volume },
    };
  }
  async release(link: ScopeLink) {
    await this.txHost.tx.projectScopeItemAssignment.update({
      where: {
        scopeItemId_assignmentId: {
          scopeItemId: link.scopeItemId,
          assignmentId: link.assignmentId,
        },
      },
      data: { plannedVolume: link.plannedVolume ?? null },
    });
  }
  private async load(projectId: string, link: ScopeLink) {
    const db = this.txHost.tx;
    const [item, assignment] = await Promise.all([
      db.projectScopeItem.findFirst({
        where: { id: link.scopeItemId, projectId },
        select: SCOPE_SPAN_SELECT,
      }),
      db.projectAssignment.findFirst({
        where: { id: link.assignmentId, projectId, stage: 'CONFIRMED' },
      }),
    ]);
    if (!item || !assignment) throw new DomainError('PROJECT_SCOPE_INVALID');
    assertAssignmentOpen(assignment.endReason);
    return { item, assignment };
  }
}
