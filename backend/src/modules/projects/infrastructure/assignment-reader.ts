import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  type Permission,
  scopeWhere,
  ownProjectAssignment,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { DocumentsFacade } from '../../documents';
import { ProjectReader } from './project-reader';
import { ASSIGNMENT_INCLUDE, toAssignment } from './project-mapping';
@Injectable()
export class AssignmentReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly projects: ProjectReader,
    private readonly docs: DocumentsFacade,
  ) {}
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.projectAssignment.findUnique({
      where: { id },
      include: ASSIGNMENT_INCLUDE,
    });
    if (!row || (permission === P.PROJECT_TARGET_ASSIGN && !row.projectId))
      throw new DomainError('NOT_FOUND');
    if (row.projectId)
      await this.projects.get(access, row.projectId, permission);
    else if (row.dealId)
      await this.docs.readDeal(access, row.dealId, permission);
    return toAssignment(row);
  }
  async list(
    access: AccessContext,
    projectId: string | null,
    dealId: string | null,
    page: PageRequest,
  ) {
    if (projectId) await this.projects.get(access, projectId, P.PROJECT_READ);
    else if (dealId)
      await this.docs.readDeal(access, dealId, P.PRELIMINARY_TEAM_READ);
    const scope = projectId
      ? scopeWhere<Prisma.ProjectAssignmentWhereInput>(access, P.TEAM_READ, {
          direction: (ids) => ({ project: { directionId: { in: ids } } }),
          scopes: {
            TEAM: ({ userId }) => ({ employee: { managerUserId: userId } }),
            ASSIGNED: () => ({
              project: { assignments: { some: ownProjectAssignment(access) } },
            }),
          },
        })
      : {};
    const where: Prisma.ProjectAssignmentWhereInput = {
      AND: [{ projectId, dealId }, scope],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.projectAssignment.findMany({
        where,
        include: ASSIGNMENT_INCLUDE,
        orderBy: [{ validFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(page),
      }),
      this.txHost.tx.projectAssignment.count({ where }),
    ]);
    return toPage(rows.map(toAssignment), total, page);
  }
}
