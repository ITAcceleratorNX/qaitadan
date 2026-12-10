import { scopeRemainder } from '../domain/scope-allocation';
import { utcToBusinessDate } from '../../../platform/time/business-date';
import { ScopeFacts } from './scope-facts.reader';
import { scopeItemInclude } from './scope-facts';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { Prisma } from '@prisma/client';
import {
  type AccessContext,
  activeAssignmentPeriod,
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
import type {
  ProjectFilter,
  ProjectRecord,
  TeamSummary,
} from '../application/project.types';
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
/** Сколько участников показывает реестр; полный состав — вкладка «Команда». */
const TEAM_PREVIEW = 5;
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
        filter.responsibleUserId
          ? { responsibleUserId: filter.responsibleUserId, AND: [details] }
          : {},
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
      await this.withTeams(
        access,
        await this.facts.projects(access, rows.map(toProject)),
      ),
      total,
      filter,
    );
  }
  /**
   * Ответственные проектов, которые читатель видит не только ссылкой: варианты фильтра
   * реестра. Область та же, что у фильтра `responsibleUserId` в `list()`.
   */
  async responsibles(access: AccessContext) {
    const details = anyProjectWhere(
      projectsInScope(access, P.PROJECT_READ),
      distributionWhere(access),
    );
    return this.txHost.tx.user.findMany({
      where: {
        responsibleProjects: {
          some: { AND: [projectWhere(access, P.PROJECT_LINK_READ), details] },
        },
      },
      select: { id: true, fullName: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
    });
  }
  async get(access: AccessContext, id: string, permission: Permission) {
    const row = await this.txHost.tx.project.findFirst({
      where: { AND: [{ id }, projectWhere(access, permission)] },
      include: projectInclude(access),
    });
    if (!row) throw new DomainError('NOT_FOUND');
    const [project] = await this.withTeams(access, [
      await this.facts.project(access, toProject(row)),
    ]);
    if (!project) throw new DomainError('NOT_FOUND');
    return project;
  }
  /**
   * Действующий подтверждённый состав страницы проектов одним запросом. Показывать ли его,
   * решает presenter по team.read для каждого проекта.
   */
  private async withTeams(
    access: AccessContext,
    projects: readonly ProjectRecord[],
  ): Promise<ProjectRecord[]> {
    if (projects.length === 0) return [];
    const rows = await this.txHost.tx.projectAssignment.findMany({
      where: {
        AND: [
          { projectId: { in: projects.map((p) => p.id) }, stage: 'CONFIRMED' },
          activeAssignmentPeriod(access),
        ],
      },
      select: {
        projectId: true,
        employeeId: true,
        employee: { select: { fullName: true } },
        projectRole: { select: { name: true } },
      },
      orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
    });
    const teams = new Map<string, TeamSummary>();
    for (const row of rows) {
      if (!row.projectId) continue;
      const team = teams.get(row.projectId) ?? { count: 0, members: [] };
      teams.set(row.projectId, {
        count: team.count + 1,
        members:
          team.members.length < TEAM_PREVIEW
            ? [
                ...team.members,
                {
                  employeeId: row.employeeId,
                  employeeName: row.employee.fullName,
                  roleName: row.projectRole.name,
                },
              ]
            : team.members,
      });
    }
    return projects.map((p) => ({ ...p, team: teams.get(p.id) ?? p.team }));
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
    const items = await this.facts.items(access, rows.map(toScopeItem));
    const remainders = await this.remainders(items.map((item) => item.id));
    return toPage(
      items.map((item) => ({ ...item, ...remainders.get(item.id) })),
      total,
      page,
    );
  }
  /** Распределено и остаток по позициям (ТЗ проектов §5): все связи, без области читателя. */
  private async remainders(itemIds: readonly string[]) {
    if (!itemIds.length)
      return new Map<string, ReturnType<typeof scopeRemainder>>();
    const rows = await this.txHost.tx.projectScopeItem.findMany({
      where: { id: { in: [...itemIds] } },
      select: {
        id: true,
        plannedVolume: true,
        period: { select: { startsOn: true, endsOn: true } },
        assignments: {
          select: {
            plannedVolume: true,
            assignment: { select: { validFrom: true, validTo: true } },
          },
        },
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        scopeRemainder(
          row.plannedVolume?.toString() ?? null,
          {
            startsOn: utcToBusinessDate(row.period.startsOn),
            endsOn: utcToBusinessDate(row.period.endsOn),
          },
          row.assignments.map(({ plannedVolume, assignment }) => ({
            validFrom: utcToBusinessDate(assignment.validFrom),
            validTo:
              assignment.validTo && utcToBusinessDate(assignment.validTo),
            volume: plannedVolume?.toString() ?? null,
          })),
        ),
      ]),
    );
  }
}
