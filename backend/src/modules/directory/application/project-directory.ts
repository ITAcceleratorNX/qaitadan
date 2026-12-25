import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { assertSelectable } from '../../../platform/records';
import { isAdwaveRole } from '../domain/adwave-roles';
import { CapacityNormsService } from './capacity-norms.service';

/** Кандидат в команду: действующий исполнитель направления со специализацией роли. */
export interface TeamCandidate {
  readonly employeeId: string;
  readonly fullName: string;
  readonly category: 'STAFF' | 'FREELANCER';
  readonly position: string | null;
  readonly managerUserId: string | null;
  readonly specializationId: string | null;
}

export interface ProjectRules {
  readonly teamAssignmentMode: 'OPERATIONS_DIRECTOR' | 'TEAM_LEADS';
  readonly prolongationLeadDays: number;
  readonly prolongationOwnerRoleId: string;
  readonly ownerRoleCode: string;
  /** Стратсессия обязательна (Qaitadan): этап «Подготовка» и единственный пункт проекта */
  readonly requiresStrategySession: boolean;
  /** Оплата по схемам AdWave (ТЗ 2.1): доли участия и ставка назначения */
  readonly adwavePay: boolean;
}
@Injectable()
export class ProjectDirectory {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly norms: CapacityNormsService,
  ) {}
  /**
   * Сотрудники и внешние партнёры, которых можно назначить на роль в направлении
   * (ТЗ проектов §4.2). Те же условия, что проверяет assignment().
   */
  async candidates(
    directionId: string,
    projectRoleId: string,
    managerUserId?: string,
  ): Promise<TeamCandidate[]> {
    const role = await this.txHost.tx.projectRole.findFirst({
      where: { id: projectRoleId, isActive: true },
      include: { specialization: { include: { directions: true } } },
    });
    if (!role) throw new DomainError('NOT_FOUND');
    if (
      role.specialization?.directions.length &&
      !role.specialization.directions.some((d) => d.directionId === directionId)
    )
      return [];
    if (!isAdwaveRole(role.code) && (await this.paysAdwave(directionId)))
      return [];
    const rows = await this.txHost.tx.employee.findMany({
      where: {
        isActive: true,
        isProjectPerformer: true,
        anonymizedAt: null,
        directions: { some: { directionId } },
        ...(role.specializationId
          ? {
              specializations: {
                some: { specializationId: role.specializationId },
              },
            }
          : {}),
        ...(managerUserId ? { managerUserId } : {}),
      },
      select: {
        id: true,
        fullName: true,
        category: true,
        position: true,
        managerUserId: true,
      },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return rows.map((row) => ({
      employeeId: row.id,
      fullName: row.fullName,
      category: row.category,
      position: row.position,
      managerUserId: row.managerUserId,
      specializationId: role.specializationId,
    }));
  }
  /** Норматив «проектов одновременно» для сотрудника; null — нет или не видно без workload.read. */
  async maxActiveProjects(
    access: AccessContext,
    employeeId: string,
    specializationId: string,
    directionId: string,
    date: string,
  ) {
    const norm = await this.norms.findApplicable(access, {
      employeeId,
      specializationId,
      directionId,
      metric: 'MAX_ACTIVE_PROJECTS',
      context: 'EMPLOYEE',
      date,
    });
    return norm ? norm.value : null;
  }
  async rules(directionId: string): Promise<ProjectRules> {
    const row = await this.txHost.tx.direction.findUniqueOrThrow({
      where: { id: directionId },
      include: { prolongationOwnerRole: true },
    });
    return {
      teamAssignmentMode: row.teamAssignmentMode,
      prolongationLeadDays: row.prolongationLeadDays,
      prolongationOwnerRoleId: row.prolongationOwnerRoleId,
      ownerRoleCode: row.prolongationOwnerRole.code,
      requiresStrategySession: row.requiresStrategySession,
      adwavePay: row.adwavePay,
    };
  }
  async assignment(
    employeeId: string,
    projectRoleId: string,
    directionId: string,
  ) {
    const db = this.txHost.tx;
    // Serialize assignment creation with employee archive. Both paths lock the
    // employee row before checking the state that gates the operation.
    await db.$queryRaw`SELECT "id" FROM "employees" WHERE "id" = ${employeeId}::uuid FOR NO KEY UPDATE`;
    await assertSelectable(db.employee, 'ASSIGNMENT_EMPLOYEE_INVALID', [
      employeeId,
    ]);
    await assertSelectable(db.projectRole, 'ASSIGNMENT_EMPLOYEE_INVALID', [
      projectRoleId,
    ]);
    const [employee, role] = await Promise.all([
      db.employee.findUniqueOrThrow({
        where: { id: employeeId },
        include: { directions: true, specializations: true },
      }),
      db.projectRole.findUniqueOrThrow({
        where: { id: projectRoleId },
        include: {
          specialization: { include: { directions: true } },
        },
      }),
    ]);
    if (
      employee.anonymizedAt ||
      !employee.isProjectPerformer ||
      !employee.directions.some((d) => d.directionId === directionId) ||
      (role.specializationId &&
        !employee.specializations.some(
          (s) => s.specializationId === role.specializationId,
        )) ||
      (role.specialization?.directions.length &&
        !role.specialization.directions.some(
          (direction) => direction.directionId === directionId,
        ))
    )
      throw new DomainError('ASSIGNMENT_EMPLOYEE_INVALID');
    if (!isAdwaveRole(role.code) && (await this.paysAdwave(directionId)))
      throw new DomainError('ADWAVE_ROLE_NOT_ALLOWED');
    if (role.code === 'TEAM_LEAD' || role.code === 'OPERATIONS_MARKETER')
      await this.responsible(employee.userId, directionId, role.code);
    return {
      id: employee.id,
      managerUserId: employee.managerUserId,
      userId: employee.userId,
      roleCode: role.code,
      specializationId: role.specializationId,
    };
  }
  private async paysAdwave(directionId: string) {
    const { adwavePay } = await this.txHost.tx.direction.findUniqueOrThrow({
      where: { id: directionId },
      select: { adwavePay: true },
    });
    return adwavePay;
  }
  async responsible(
    userId: string | null,
    directionId: string,
    roleCode: string,
  ) {
    if (!userId) throw new DomainError('PROJECT_RESPONSIBLE_INVALID');
    const valid = await this.txHost.tx.user.count({
      where: { AND: [{ id: userId }, responsibleWhere(directionId, roleCode)] },
    });
    if (!valid) throw new DomainError('PROJECT_RESPONSIBLE_INVALID');
  }
  /** Кого можно назначить ответственным проекта: тот же отбор, что в проверке. */
  async responsibleCandidates(directionId: string, roleCode: string) {
    return this.txHost.tx.user.findMany({
      where: responsibleWhere(directionId, roleCode),
      select: { id: true, fullName: true },
      orderBy: [{ fullName: 'asc' }, { id: 'asc' }],
      take: 200,
    });
  }
  /** Уровень сложности выбирается только из шкалы направления проекта. */
  async complexityLevel(id: string, directionId: string) {
    const found = await this.txHost.tx.projectComplexityLevel.count({
      where: { id, directionId },
    });
    if (!found) throw new DomainError('PROJECT_COMPLEXITY_INVALID');
  }
  async roleId(code: string) {
    const row = await this.txHost.tx.projectRole.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!row) throw new DomainError('ASSIGNMENT_EMPLOYEE_INVALID');
    return row.id;
  }
  async refusal(id: string) {
    await assertSelectable(
      this.txHost.tx.prolongationRefusalReason,
      'PROLONGATION_REASON_REQUIRED',
      [id],
    );
  }
}

/**
 * Ответственный за проект — держатель роли CRM с тем же кодом, что у роли в проекте, в
 * направлении проекта. Перевести на право — §4 плана ролей.
 */
function responsibleWhere(directionId: string, roleCode: string) {
  if (roleCode !== 'TEAM_LEAD' && roleCode !== 'OPERATIONS_MARKETER')
    return { id: { in: [] } };
  return {
    isActive: true,
    employee: {
      isActive: true,
      anonymizedAt: null,
      directions: { some: { directionId } },
    },
    roles: {
      some: {
        // eslint-disable-next-line no-restricted-syntax -- известный долг, §4 плана ролей: нужно решение ПМ, каким правом заменить
        role: { code: roleCode },
        directions: { some: { directionId } },
      },
    },
  };
}
