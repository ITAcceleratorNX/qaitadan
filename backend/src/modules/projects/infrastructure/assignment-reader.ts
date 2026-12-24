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
  activeAssignmentPeriod,
  projectsInScope,
} from '../../../access/policy';
import type { EmployeeLoad } from '../application/project.types';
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
  /**
   * Действующие подтверждённые участия сотрудников на бизнес-дату. Число — по всем проектам
   * (это занятость человека), названия — только проектов, которые читатель видит.
   */
  async loads(access: AccessContext, employeeIds: readonly string[]) {
    const result = new Map<string, EmployeeLoad>(
      employeeIds.map((id) => [id, { activeProjects: 0, visibleProjects: [] }]),
    );
    if (!employeeIds.length) return result;
    const active = {
      employeeId: { in: [...employeeIds] },
      stage: 'CONFIRMED' as const,
      project: {
        status: { notIn: ['COMPLETED' as const, 'TERMINATED' as const] },
      },
    };
    const [counts, visible] = await Promise.all([
      this.txHost.tx.projectAssignment.findMany({
        where: { AND: [active, activeAssignmentPeriod(access)] },
        select: { employeeId: true, projectId: true },
        distinct: ['employeeId', 'projectId'],
      }),
      this.txHost.tx.projectAssignment.findMany({
        where: {
          AND: [
            active,
            activeAssignmentPeriod(access),
            { project: projectsInScope(access, P.PROJECT_LINK_READ) },
          ],
        },
        select: {
          employeeId: true,
          project: { select: { id: true, name: true } },
        },
        distinct: ['employeeId', 'projectId'],
        orderBy: { project: { name: 'asc' } },
      }),
    ]);
    const projects = new Map<string, { id: string; name: string }[]>();
    for (const row of visible)
      if (row.project)
        projects.set(row.employeeId, [
          ...(projects.get(row.employeeId) ?? []),
          row.project,
        ]);
    for (const id of employeeIds)
      result.set(id, {
        activeProjects: counts.filter((row) => row.employeeId === id).length,
        visibleProjects: projects.get(id) ?? [],
      });
    return result;
  }
  /** AdWave платит по своим схемам (ТЗ 2.1), условия сотрудника там не применяются. */
  async withoutTerm(access: AccessContext, employeeId: string) {
    const rows = await this.txHost.tx.projectAssignment.findMany({
      where: {
        employeeId,
        stage: 'CONFIRMED',
        endReason: null,
        paymentTermId: null,
        project: {
          AND: [
            projectsInScope(access, P.COMPENSATION_WRITE),
            {
              status: { notIn: ['COMPLETED', 'TERMINATED'] },
              direction: { adwavePay: false },
            },
          ],
        },
      },
      include: {
        ...ASSIGNMENT_INCLUDE,
        project: { select: { directionId: true } },
        projectRole: true,
      },
      orderBy: { id: 'asc' },
    });
    return rows.flatMap((row) =>
      row.project
        ? [
            {
              assignment: toAssignment(row),
              specializationId: row.projectRole.specializationId,
              directionId: row.project.directionId,
            },
          ]
        : [],
    );
  }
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
    // Проект должен быть виден читателю (свой, «для взятия» или целиком); какие строки
    // команды видны, решает область team.read ниже
    if (projectId)
      await this.projects.get(access, projectId, P.PROJECT_LINK_READ);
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
