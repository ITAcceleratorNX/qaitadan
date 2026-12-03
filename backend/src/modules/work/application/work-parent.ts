import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  type Permission,
  type WorkAnchor,
} from '../../../access/policy';
import { SalesFacade } from '../../sales';
import { ProjectWorkFacade } from '../../projects';
import { assertWorkBinding, type WorkBinding } from '../domain/task-policy';
export interface WorkParent {
  readonly id: string;
  readonly projectId: string | null;
  readonly dealId: string;
  readonly clientId: string;
  readonly directionId: string | null;
  readonly name: string;
  readonly status: string;
  readonly stage?: string;
  readonly actorMember: boolean;
  readonly actorProjectRoles: readonly string[];
  readonly requiresStrategySession: boolean;
}
@Injectable()
export class WorkParents {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sales: SalesFacade,
    private readonly projects: ProjectWorkFacade,
  ) {}
  async read(
    access: AccessContext,
    binding: WorkBinding,
    permission: Permission,
  ): Promise<WorkParent> {
    assertWorkBinding(binding);
    if (binding.projectId)
      return this.projects.read(access, binding.projectId, permission);
    if (!binding.dealId) throw new Error('Work binding has no deal');
    const deal = await this.sales.readDeal(access, binding.dealId, permission);
    return {
      id: deal.id,
      projectId: null,
      dealId: deal.id,
      clientId: deal.clientId,
      directionId: deal.directionId,
      name: deal.title,
      status: deal.status,
      stage: deal.stage,
      actorMember: false,
      actorProjectRoles: [],
      requiresStrategySession: false,
    };
  }
  async withParent<T>(
    access: AccessContext,
    binding: WorkBinding,
    permission: Permission,
    run: (parent: WorkParent) => Promise<T>,
  ) {
    const ref = await this.read(access, binding, permission);
    return this.txHost.withTransaction(async () => {
      if (ref.projectId)
        return run(await this.projects.claim(access, ref, permission));
      const current = await this.sales.claimDeal(
        access,
        ref.dealId,
        permission,
      );
      return run({
        ...ref,
        status: current.status,
        stage: current.stage,
        name: current.title,
        directionId: current.directionId,
      });
    });
  }
  withChild<T>(
    access: AccessContext,
    ref: WorkParent,
    anchor: WorkAnchor,
    run: (parent: WorkParent) => Promise<T>,
  ) {
    return this.txHost.withTransaction(async () => {
      if (ref.projectId)
        return run(
          await this.projects.claimChild(
            access,
            ref.projectId,
            ref.dealId,
            anchor,
          ),
        );
      await this.sales.claimWorkDeal(access, ref.dealId, anchor);
      return run(ref);
    });
  }
  scope(projectId: string, periodId?: string | null, scopeId?: string | null) {
    return this.projects.scope(projectId, periodId, scopeId);
  }
}
