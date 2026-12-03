import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  ownProjectAssignment,
  projectsInScope,
} from '../../../access/policy';
import type {
  ContractSnapshot,
  ContractHead,
} from '../application/contracts.types';
interface SnapshotContext {
  readonly snapshot: ContractSnapshot;
  readonly head: ContractHead;
}
@Injectable()
export class ContractVolumes {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async project(
    access: AccessContext,
    records: readonly SnapshotContext[],
  ): Promise<Map<string, ContractSnapshot>> {
    const result = new Map(records.map((r) => [r.snapshot.id, r.snapshot]));
    const limited = records.filter(
      ({ head }) =>
        !access.allows(P.CONTRACT_READ, head.directionId, {
          RESPONSIBLE: head.responsibleUserId === access.userId,
        }) &&
        !access.allows(P.PROJECT_SCOPE_ALL_READ, head.directionId, {
          ASSIGNED: true,
        }),
    );
    if (!limited.length) return result;
    const ids = limited.flatMap((r) => r.snapshot.items.map((i) => i.id));
    const volumes = await this.loadVolumes(access, ids);
    for (const { snapshot } of limited)
      result.set(snapshot.id, {
        ...snapshot,
        items: snapshot.items
          .filter((i) => volumes.has(i.id))
          .map((i) => ({ ...i, volume: volumes.get(i.id) ?? null })),
      });
    return result;
  }
  private async loadVolumes(access: AccessContext, ids: string[]) {
    const rows = await this.txHost.tx.projectScopeItem.findMany({
      where: {
        contractItemId: { in: ids },
        project: projectsInScope(access, P.CONTRACT_SCOPE_READ),
        assignments: { some: { assignment: ownProjectAssignment(access) } },
      },
      select: {
        contractItemId: true,
        assignments: {
          where: { assignment: ownProjectAssignment(access) },
          select: { plannedVolume: true },
        },
      },
      orderBy: { period: { seqNo: 'desc' } },
    });
    const volumes = new Map<string, string | null>();
    for (const row of rows)
      if (row.contractItemId && !volumes.has(row.contractItemId)) {
        volumes.set(
          row.contractItemId,
          row.assignments.some((a) => a.plannedVolume !== null)
            ? row.assignments
                .reduce(
                  (sum, a) => sum.add(a.plannedVolume ?? 0),
                  new Prisma.Decimal(0),
                )
                .toString()
            : null,
        );
      }
    return volumes;
  }
}
