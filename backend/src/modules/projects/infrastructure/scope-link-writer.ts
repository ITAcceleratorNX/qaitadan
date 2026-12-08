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
@Injectable()
export class ScopeLinkWriter extends ScopeAllocationRepository {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly catalog: CatalogSelection,
  ) {
    super();
  }
  async execute(projectId: string, link: ScopeLink) {
    const db = this.txHost.tx;
    const { item, assignment } = await this.load(projectId, link);
    const previous = item.assignments.find(
      (a) => a.assignmentId === link.assignmentId,
    );
    const volume = link.plannedVolume ?? null;
    const spans = item.assignments
      .filter((a) => a.assignmentId !== link.assignmentId)
      .map(({ assignment, plannedVolume }) =>
        span(assignment, plannedVolume?.toString() ?? null),
      );
    spans.push(span(assignment, volume));
    assertScopeAllocation(
      item.plannedVolume?.toString() ?? null,
      item.workUnitId,
      {
        startsOn: utcToBusinessDate(item.period.startsOn),
        endsOn: utcToBusinessDate(item.period.endsOn),
      },
      spans,
    );
    await this.catalog.assertQuantities(
      [{ workUnitId: item.workUnitId, volume }],
      [{ workUnitId: item.workUnitId, volume: previous?.plannedVolume }],
    );
    await db.projectScopeItemAssignment.upsert({
      where: {
        scopeItemId_assignmentId: {
          scopeItemId: link.scopeItemId,
          assignmentId: link.assignmentId,
        },
      },
      create: { ...link, projectId, plannedVolume: volume },
      update: { plannedVolume: volume },
    });
    return {
      before: previous
        ? {
            scopeItemId: previous.scopeItemId,
            assignmentId: previous.assignmentId,
            plannedVolume: previous.plannedVolume?.toString() ?? null,
          }
        : null,
      after: { ...link, plannedVolume: volume },
    };
  }
  private async load(projectId: string, link: ScopeLink) {
    const db = this.txHost.tx;
    const [item, assignment] = await Promise.all([
      db.projectScopeItem.findFirst({
        where: { id: link.scopeItemId, projectId },
        include: {
          period: true,
          assignments: { include: { assignment: true } },
        },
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

function span(
  assignment: { validFrom: Date; validTo: Date | null },
  volume: string | null,
) {
  return {
    validFrom: utcToBusinessDate(assignment.validFrom),
    validTo: assignment.validTo && utcToBusinessDate(assignment.validTo),
    volume,
  };
}
