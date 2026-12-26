import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  AccessContext,
  activeAssignmentPeriod,
  P,
  type Permission,
  USER_ROLES_SELECT,
  assignmentsOf,
  rolesGrantingWhere,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { assertSelectable } from '../../../platform/records';
import { assertWorkQuantities } from './work-quantities';
export interface WorkEmployee {
  readonly id: string;
  readonly userId: string | null;
  readonly active: boolean;
  readonly projectMember: boolean;
  readonly hadMembership: boolean;
  readonly codes: readonly string[];
}
const actorSelect = {
  id: true,
  isActive: true,
  temporaryPasswordExpiresAt: true,
  roles: USER_ROLES_SELECT,
  employee: { select: { id: true, isActive: true, anonymizedAt: true } },
} as const;
/**
 * Человек без карточки сотрудника участвует в работе, если его роли открывают ему все
 * записи: так работают руководители. Одноразовый пароль не учитывается — важно, кем
 * человек работает, а не может ли он войти прямо сейчас.
 */
const reachesAll = (
  row: { id: string } & Parameters<typeof assignmentsOf>[0],
  permission: Permission,
) =>
  new AccessContext(row.id, assignmentsOf(row), null).allows(
    permission,
    null,
    {},
  );
function employeeSelect(projectId: string | null) {
  return {
    id: true,
    userId: true,
    isActive: true,
    anonymizedAt: true,
    specializations: {
      select: {
        specialization: {
          select: { code: true, isActive: true, isSystem: true },
        },
      },
    },
    assignments: {
      where: {
        projectId: projectId ?? '00000000-0000-0000-0000-000000000000',
        stage: 'CONFIRMED',
      },
      take: 1,
      select: { id: true },
    },
  } as const;
}
@Injectable()
export class WorkDirectory {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async employee(
    access: AccessContext,
    id: string,
    projectId: string | null,
  ): Promise<WorkEmployee> {
    const row = await this.txHost.tx.employee.findUnique({
      where: { id },
      select: employeeSelect(projectId),
    });
    if (!row) throw new DomainError('TASK_ASSIGNMENT_FORBIDDEN');
    const projectMember = projectId
      ? (await this.txHost.tx.projectAssignment.count({
          where: {
            AND: [
              { projectId, employeeId: id, stage: 'CONFIRMED' },
              activeAssignmentPeriod(access),
            ],
          },
        })) > 0
      : false;
    return {
      id: row.id,
      userId: row.userId,
      active: row.isActive && !row.anonymizedAt,
      projectMember,
      hadMembership: row.assignments.length > 0,
      codes: row.specializations.flatMap((s) =>
        s.specialization.isSystem &&
        s.specialization.isActive &&
        s.specialization.code
          ? [s.specialization.code]
          : [],
      ),
    };
  }
  /**
   * Кандидаты в получатели задачи для формы: в проекте — действующие участники команды,
   * по сделке — действующие сотрудники (не больше 200). Права проверяет вызывающий.
   */
  async candidates(
    access: AccessContext,
    projectId: string | null,
  ): Promise<(WorkEmployee & { readonly fullName: string })[]> {
    const rows = await this.txHost.tx.employee.findMany({
      where: {
        isActive: true,
        anonymizedAt: null,
        ...(projectId && {
          assignments: {
            some: {
              AND: [
                { projectId, stage: 'CONFIRMED' },
                activeAssignmentPeriod(access),
              ],
            },
          },
        }),
      },
      select: { ...employeeSelect(projectId), fullName: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 200,
    });
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      fullName: row.fullName,
      active: true,
      projectMember: !!projectId,
      hadMembership: row.assignments.length > 0,
      codes: row.specializations.flatMap((s) =>
        s.specialization.isSystem &&
        s.specialization.isActive &&
        s.specialization.code
          ? [s.specialization.code]
          : [],
      ),
    }));
  }
  assertQuantity(workUnitId: string | null, volume?: string | null) {
    return assertWorkQuantities(this.txHost.tx, [{ workUnitId, volume }]);
  }
  /** Правила единицы работ для сдачи: длительность каждой штуки (ADR-28 D3). */
  async unitRules(id: string | null) {
    if (!id) return { tracksDuration: false };
    const row = await this.txHost.tx.workUnit.findUnique({
      where: { id },
      select: { tracksDuration: true },
    });
    return { tracksDuration: row?.tracksDuration ?? false };
  }
  async unit(id: string) {
    await assertSelectable(this.txHost.tx.workUnit, 'TASK_SOURCE_INVALID', [
      id,
    ]);
  }
  /** Для изменения задачи: учётные записи блокируются в одном порядке. */
  async actors(ids: readonly string[], businessDate: string | null) {
    const ordered = [...new Set(ids)].sort();
    await this.txHost.tx
      .$queryRaw`SELECT id FROM users WHERE id=ANY(${ordered}::uuid[]) ORDER BY id FOR UPDATE`;
    return this.readActors(ordered, businessDate);
  }
  /** Те же сведения для чтения, без блокировки. */
  async readActors(ids: readonly string[], businessDate: string | null) {
    const rows = await this.txHost.tx.user.findMany({
      where: { id: { in: [...ids] } },
      select: actorSelect,
    });
    return rows.map((row) => ({
      id: row.id,
      available:
        row.isActive &&
        (row.employee
          ? row.employee.isActive && !row.employee.anonymizedAt
          : reachesAll(row, P.TASK_READ)),
      access: new AccessContext(
        row.id,
        assignmentsOf(row),
        row.employee?.isActive && !row.employee.anonymizedAt
          ? row.employee.id
          : null,
        null,
        Boolean(row.temporaryPasswordExpiresAt),
        businessDate,
      ),
      active: row.isActive,
    }));
  }
  async participantUser(
    id: string,
    projectId: string,
    management: boolean,
    access: AccessContext,
  ) {
    const row = await this.txHost.tx.user.findFirst({
      where: { id, isActive: true },
      select: {
        id: true,
        employee: { select: { id: true } },
        roles: USER_ROLES_SELECT,
      },
    });
    if (!row) throw new DomainError('EVENT_PARTICIPANT_INVALID');
    if (management || reachesAll(row, P.EVENT_READ)) return;
    if (!row.employee) throw new DomainError('EVENT_PARTICIPANT_INVALID');
    const member = await this.employee(access, row.employee.id, projectId);
    if (!member.active || !member.projectMember)
      throw new DomainError('EVENT_PARTICIPANT_INVALID');
  }
  /**
   * Согласующие стратсессии: действующие пользователи с правом на стратсессии во всех
   * проектах направления (ADR-27 D8). Выбор по праву, а не по коду роли CEO (ADR-26).
   */
  async strategyApprovers(directionId: string): Promise<string[]> {
    const rows = await this.txHost.tx.user.findMany({
      where: {
        isActive: true,
        roles: {
          some: rolesGrantingWhere(P.STRATEGY_SESSION_WRITE, directionId, [
            'ALL',
          ]),
        },
      },
      select: { id: true },
      orderBy: { id: 'asc' },
      take: 50,
    });
    return rows.map((row) => row.id);
  }
}
