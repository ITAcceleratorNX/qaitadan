import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext, Permission } from '../../../access/policy';
import { DocumentsFacade, type DocumentDeal } from '../../documents';
import { ProjectRepository } from './project.repository';
import type {
  ProjectRecord,
  PeriodRecord,
  AssignmentRecord,
} from './project.types';
@Injectable()
export class ProjectLocks {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly docs: DocumentsFacade,
    private readonly projects: ProjectRepository,
  ) {}
  withDeal<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number | undefined,
    run: (deal: DocumentDeal) => Promise<T>,
  ) {
    return this.txHost.withTransaction(async () =>
      run(await this.docs.claimDeal(access, id, permission, version)),
    );
  }
  async withProject<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number | undefined,
    run: (project: ProjectRecord) => Promise<T>,
  ) {
    const ref = await this.projects.get(access, id, permission);
    return this.txHost.withTransaction(async () => {
      await this.docs.claimProjectDeal(access, ref.dealId, id, permission);
      await this.projects.claim(access, id, permission, version);
      return run(await this.projects.get(access, id, permission));
    });
  }

  async withPeriod<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number,
    run: (period: PeriodRecord, project: ProjectRecord) => Promise<T>,
  ) {
    const ref = await this.projects.period(access, id, permission);
    return this.withProject(
      access,
      ref.projectId,
      permission,
      undefined,
      async (project) => {
        await this.projects.claimPeriod(id, version);
        return run(await this.projects.period(access, id, permission), project);
      },
    );
  }
  async withAssignment<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number,
    run: (
      assignment: AssignmentRecord,
      project: ProjectRecord | null,
      deal: DocumentDeal | null,
    ) => Promise<T>,
  ) {
    const ref = await this.projects.assignment(access, id, permission);
    const execute = async (
      project: ProjectRecord | null,
      deal: DocumentDeal | null,
    ) => {
      await this.projects.claimAssignment(id, version);
      return run(
        await this.projects.assignment(access, id, permission),
        project,
        deal,
      );
    };
    if (ref.projectId)
      return this.withProject(
        access,
        ref.projectId,
        permission,
        undefined,
        (p) => execute(p, null),
      );
    if (!ref.dealId) throw new Error('Assignment has no parent');
    return this.withDeal(access, ref.dealId, permission, undefined, (d) =>
      execute(null, d),
    );
  }
}
