import { ScopeFacts } from './scope-facts.reader';
import { scopeItemInclude } from './scope-facts';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  P,
  type Permission,
  projectsInScope,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  searchFilter,
  type PageRequest,
} from '../../../platform/http/page';
import type { ProjectFilter } from '../application/project.types';
import {
  distributionWhere,
  anyProjectWhere,
  projectWhere,
  scopeItemsWhere,
} from './project-scope';
import {
  projectInclude,
  PERIOD_INCLUDE,
  toProject,
  toPeriod,
  toScopeItem,
} from './project-mapping';
@Injectable()
export class ProjectReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly facts: ScopeFacts,
  ) {}
  async list(access: AccessContext, filter: ProjectFilter) {
    const q = searchFilter(filter.q);
    const details = anyProjectWhere(
      projectsInScope(access, P.PROJECT_READ),
      distributionWhere(access),
    );
    const where: Prisma.ProjectWhereInput = {
      AND: [
        projectWhere(access, P.PROJECT_LINK_READ),
        filter.directionId
          ? { directionId: filter.directionId, AND: [details] }
          : {},
        filter.status ? { status: filter.status, AND: [details] } : {},
        q ? { name: q, AND: [details] } : {},
      ],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.project.findMany({
        where,
        include: projectInclude(access),
        orderBy: { id: 'asc' },
        ...pageWindow(filter),
      }),
      this.txHost.tx.project.count({ where }),
    ]);
    return toPage(
      await this.facts.projects(access, rows.map(toProject)),
      total,
      filter,
    );
  }
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.project.findFirst({
      where: { AND: [{ id }, projectWhere(access, permission)] },
      include: projectInclude(access),
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return this.facts.project(access, toProject(row));
  }
  async period(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.projectPeriod.findFirst({
      where: { id, project: projectWhere(access, permission) },
      include: {
        ...PERIOD_INCLUDE,
        scopeItems: {
          include: scopeItemInclude(
            permission === P.PROJECT_SCOPE_READ ? access : undefined,
          ),
          where:
            permission === P.PROJECT_SCOPE_READ ? scopeItemsWhere(access) : {},
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return this.facts.period(access, toPeriod(row));
  }
  async periods(access: AccessContext, projectId: string, page: PageRequest) {
    await this.get(access, projectId, P.PROJECT_SCOPE_READ);
    const where = { projectId };
    const [rows, total] = await Promise.all([
      this.txHost.tx.projectPeriod.findMany({
        where,
        include: {
          ...PERIOD_INCLUDE,
          scopeItems: {
            include: scopeItemInclude(access),
            where: scopeItemsWhere(access),
            orderBy: { id: 'asc' },
          },
        },
        orderBy: { seqNo: 'desc' },
        ...pageWindow(page),
      }),
      this.txHost.tx.projectPeriod.count({ where }),
    ]);
    return toPage(
      await this.facts.periods(access, rows.map(toPeriod)),
      total,
      page,
    );
  }
  async scopeItems(
    access: AccessContext,
    projectId: string,
    page: PageRequest,
    periodId?: string,
  ) {
    await this.get(access, projectId, P.PROJECT_SCOPE_READ);
    const where: Prisma.ProjectScopeItemWhereInput = {
      AND: [{ projectId, projectPeriodId: periodId }, scopeItemsWhere(access)],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.projectScopeItem.findMany({
        where,
        include: scopeItemInclude(access),
        orderBy: { id: 'asc' },
        ...pageWindow(page),
      }),
      this.txHost.tx.projectScopeItem.count({ where }),
    ]);
    return toPage(
      await this.facts.items(access, rows.map(toScopeItem)),
      total,
      page,
    );
  }
}
