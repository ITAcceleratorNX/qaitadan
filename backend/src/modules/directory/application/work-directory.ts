import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  AccessContext,
  activeAssignmentPeriod,
  P,
  type Permission,
  type RoleAssignment,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { assertSelectable } from '../../../platform/records';
export interface WorkEmployee {
  readonly id: string;
  readonly userId: string | null;
  readonly active: boolean;
  readonly projectMember: boolean;
  readonly hadMembership: boolean;
  readonly codes: readonly string[];
}
const rolesSelect = {
  select: { role: true, directions: { select: { directionId: true } } },
} as const;
const actorSelect = {
  id: true,
  isActive: true,
  temporaryPasswordExpiresAt: true,
  roles: rolesSelect,
  employee: { select: { id: true, isActive: true, anonymizedAt: true } },
} as const;
interface WithRoles {
  readonly id: string;
  readonly roles: readonly {
    readonly role: RoleAssignment['role'];
    readonly directions: readonly { readonly directionId: string }[];
  }[];
}
const assignmentsOf = (row: WithRoles) =>
  row.roles.map((r) => ({
    role: r.role,
    directionIds: r.directions.map((d) => d.directionId),
  }));
/**
 * Человек без карточки сотрудника участвует в работе, если его роли открывают ему все
 * записи: так работают руководители. Одноразовый пароль не учитывается — важно, кем
 * человек работает, а не может ли он войти прямо сейчас.
 */
const reachesAll = (row: WithRoles, permission: Permission) =>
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
      select: { specialization: { select: { code: true, isActive: true } } },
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
        s.specialization.isActive && s.specialization.code
          ? [s.specialization.code]
          : [],
      ),
    };
  }
  async unit(id: string) {
    await assertSelectable(this.txHost.tx.workUnit, 'TASK_SOURCE_INVALID', [
      id,
    ]);
  }
  async actors(ids: readonly string[], businessDate: string | null) {
    const ordered = [...new Set(ids)].sort();
    await this.txHost.tx
      .$queryRaw`SELECT id FROM users WHERE id=ANY(${ordered}::uuid[]) ORDER BY id FOR UPDATE`;
    const rows = await this.txHost.tx.user.findMany({
      where: { id: { in: ordered } },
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
        roles: rolesSelect,
      },
    });
    if (!row) throw new DomainError('EVENT_PARTICIPANT_INVALID');
    if (management || reachesAll(row, P.EVENT_READ)) return;
    if (!row.employee) throw new DomainError('EVENT_PARTICIPANT_INVALID');
    const member = await this.employee(access, row.employee.id, projectId);
    if (!member.active || !member.projectMember)
      throw new DomainError('EVENT_PARTICIPANT_INVALID');
  }
}
