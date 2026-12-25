import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import type { VolumeFigures } from '../domain/volume-balance';
import {
  type EmployeeLoadAssignment,
  type EmployeeLoadItem,
  type AllocationVolumeRow,
  type AssignmentState,
  OPEN_TASK_STATUSES,
  TaskVolumeReader,
} from '../application/task-volume.reader';

const NO_TASK = '00000000-0000-0000-0000-000000000000';

/**
 * SQL read-модель задач для объёмов проекта. Projects не импортирует Work (ADR-24):
 * таблицы задач и приёмок читаются напрямую, как в `ScopeFacts`.
 */
/** Роль в проекте, которая по умолчанию согласует выезды (ТЗ §10). */
const SHOOT_APPROVER_PROJECT_ROLE = 'SMM';

@Injectable()
export class TaskVolumes extends TaskVolumeReader {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  /**
   * Назначение исполнителя для учитываемой задачи: подтверждённое, действующее на дату,
   * с распределением этой позиции. Без явного выбора оно должно быть единственным.
   */
  async allocation(
    projectId: string,
    scopeItemId: string,
    employeeId: string,
    assignmentId: string | null | undefined,
    day: Date,
  ): Promise<string> {
    const rows = await this.txHost.tx.projectScopeItemAssignment.findMany({
      where: {
        scopeItemId,
        projectId,
        ...(assignmentId ? { assignmentId } : {}),
        assignment: {
          employeeId,
          stage: 'CONFIRMED',
          validFrom: { lte: day },
          OR: [{ validTo: null }, { validTo: { gt: day } }],
        },
      },
      select: { assignmentId: true },
      orderBy: { assignmentId: 'asc' },
      take: 2,
    });
    const [first, second] = rows;
    if (!first) throw new DomainError('TASK_ALLOCATION_REQUIRED');
    if (second) throw new DomainError('TASK_ASSIGNMENT_INVALID');
    return first.assignmentId;
  }

  /** Назначение без проверки доступа: вызывается под блокировкой проекта. */
  async assignment(id: string, day: Date): Promise<AssignmentState> {
    const row = await this.txHost.tx.projectAssignment.findUnique({
      where: { id },
      select: {
        id: true,
        employeeId: true,
        stage: true,
        validFrom: true,
        validTo: true,
        // Ставка на эту дату: будущая смена условий её не меняет (ADR-35 п. 4)
        terms: {
          where: { validFrom: { lte: day } },
          orderBy: { validFrom: 'desc' },
          take: 1,
          select: { paymentTermId: true },
        },
      },
    });
    if (!row) throw new DomainError('TASK_ASSIGNMENT_INVALID');
    return {
      id: row.id,
      employeeId: row.employeeId,
      active:
        row.stage === 'CONFIRMED' &&
        row.validFrom <= day &&
        (row.validTo === null || row.validTo > day),
      paymentTermId: row.terms[0]?.paymentTermId ?? null,
    };
  }

  async shootApprover(projectId: string, day: Date) {
    // Роль в проекте — справочник проекта, а не роль доступа (ADR-26 не затрагивает)
    const row = await this.txHost.tx.projectAssignment.findFirst({
      where: {
        projectId,
        stage: 'CONFIRMED',
        validFrom: { lte: day },
        OR: [{ validTo: null }, { validTo: { gt: day } }],
        projectRole: { code: SHOOT_APPROVER_PROJECT_ROLE },
        employee: { user: { isActive: true } },
      },
      orderBy: [{ validFrom: 'asc' }, { id: 'asc' }],
      select: { employee: { select: { userId: true } } },
    });
    return row?.employee.userId ?? null;
  }

  /** Период начался: работу будущего периода не сдают и не принимают. */
  async periodStarted(periodId: string, day: Date) {
    const period = await this.txHost.tx.projectPeriod.findUnique({
      where: { id: periodId },
      select: { startsOn: true },
    });
    return !!period && period.startsOn <= day;
  }

  /**
   * Цифры позиции по назначению и по всей позиции. `excludeTaskId` — задача, чей
   * резерв меняется: её прежний план не считается.
   */
  async figures(
    scopeItemId: string,
    assignmentId: string,
    excludeTaskId?: string,
  ): Promise<VolumeFigures> {
    const exclude = excludeTaskId ?? NO_TASK;
    const [row] = await this.txHost.tx.$queryRaw<
      {
        contractPlan: Prisma.Decimal | null;
        allocated: Prisma.Decimal | null;
        accepted: Prisma.Decimal;
        reserved: Prisma.Decimal;
        acceptedAll: Prisma.Decimal;
        reservedAll: Prisma.Decimal;
      }[]
    >`
      SELECT si.planned_volume AS "contractPlan",
        sa.planned_volume AS "allocated",
        COALESCE((SELECT sum(a.accepted_volume) FROM task_acceptances a
          WHERE a.scope_item_id = si.id AND a.assignment_id = ${assignmentId}::uuid), 0) AS "accepted",
        COALESCE((SELECT sum(t.planned_volume) FROM tasks t
          WHERE t.scope_item_id = si.id AND t.assignment_id = ${assignmentId}::uuid
            AND t.status::text = ANY(${OPEN_TASK_STATUSES}) AND t.deleted_at IS NULL
            AND t.id <> ${exclude}::uuid), 0) AS "reserved",
        COALESCE((SELECT sum(a.accepted_volume) FROM task_acceptances a
          WHERE a.scope_item_id = si.id), 0) AS "acceptedAll",
        COALESCE((SELECT sum(t.planned_volume) FROM tasks t
          WHERE t.scope_item_id = si.id
            AND t.status::text = ANY(${OPEN_TASK_STATUSES}) AND t.deleted_at IS NULL
            AND t.id <> ${exclude}::uuid), 0) AS "reservedAll"
      FROM project_scope_items si
      LEFT JOIN project_scope_item_assignments sa
        ON sa.scope_item_id = si.id AND sa.assignment_id = ${assignmentId}::uuid
      WHERE si.id = ${scopeItemId}::uuid`;
    if (!row) throw new DomainError('TASK_SOURCE_INVALID');
    return {
      contractPlan: row.contractPlan?.toString() ?? null,
      allocated: row.allocated?.toString() ?? null,
      accepted: row.accepted.toString(),
      reserved: row.reserved.toString(),
      acceptedAll: row.acceptedAll.toString(),
      reservedAll: row.reservedAll.toString(),
    };
  }

  async allocations(
    projectId: string,
    periodId: string | null,
    employeeId: string | null,
    day: Date,
  ): Promise<AllocationVolumeRow[]> {
    const rows = await this.txHost.tx.$queryRaw<
      {
        scopeItemId: string;
        itemName: string;
        workUnitId: string | null;
        assignmentId: string;
        employeeId: string;
        employeeName: string;
        active: boolean;
        contractPlan: Prisma.Decimal | null;
        allocated: Prisma.Decimal | null;
        accepted: Prisma.Decimal;
        reserved: Prisma.Decimal;
        acceptedAll: Prisma.Decimal;
        reservedAll: Prisma.Decimal;
      }[]
    >`
      WITH period AS (
        SELECT id FROM project_periods
        WHERE project_id = ${projectId}::uuid
          AND (${periodId}::uuid IS NULL OR id = ${periodId}::uuid)
        ORDER BY starts_on DESC
        LIMIT 1
      ),
      accepted AS (
        SELECT a.scope_item_id, a.assignment_id, sum(a.accepted_volume) AS volume
        FROM task_acceptances a
        JOIN project_scope_items si ON si.id = a.scope_item_id
        WHERE si.project_period_id = (SELECT id FROM period)
        GROUP BY a.scope_item_id, a.assignment_id
      ),
      reserved AS (
        SELECT t.scope_item_id, t.assignment_id, sum(t.planned_volume) AS volume
        FROM tasks t
        WHERE t.project_period_id = (SELECT id FROM period) AND t.scope_item_id IS NOT NULL
          AND t.status::text = ANY(${OPEN_TASK_STATUSES}) AND t.deleted_at IS NULL
        GROUP BY t.scope_item_id, t.assignment_id
      )
      SELECT si.id AS "scopeItemId", si.name_snapshot AS "itemName", si.work_unit_id AS "workUnitId",
        sa.assignment_id AS "assignmentId", pa.employee_id AS "employeeId", e.full_name AS "employeeName",
        (pa.stage = 'CONFIRMED' AND pa.valid_from <= ${day}::date
          AND (pa.valid_to IS NULL OR pa.valid_to > ${day}::date)) AS "active",
        si.planned_volume AS "contractPlan", sa.planned_volume AS "allocated",
        COALESCE((SELECT volume FROM accepted x WHERE x.scope_item_id = si.id AND x.assignment_id = sa.assignment_id), 0) AS "accepted",
        COALESCE((SELECT volume FROM reserved x WHERE x.scope_item_id = si.id AND x.assignment_id = sa.assignment_id), 0) AS "reserved",
        COALESCE((SELECT sum(volume) FROM accepted x WHERE x.scope_item_id = si.id), 0) AS "acceptedAll",
        COALESCE((SELECT sum(volume) FROM reserved x WHERE x.scope_item_id = si.id), 0) AS "reservedAll"
      FROM project_scope_items si
      JOIN project_scope_item_assignments sa ON sa.scope_item_id = si.id
      JOIN project_assignments pa ON pa.id = sa.assignment_id
      JOIN employees e ON e.id = pa.employee_id
      WHERE si.project_period_id = (SELECT id FROM period) AND si.work_unit_id IS NOT NULL
        AND (${employeeId}::uuid IS NULL OR pa.employee_id = ${employeeId}::uuid)
      ORDER BY si.name_snapshot, si.id, e.full_name, sa.assignment_id`;
    return rows.map((row) => ({
      ...row,
      contractPlan: row.contractPlan?.toString() ?? null,
      allocated: row.allocated?.toString() ?? null,
      accepted: row.accepted.toString(),
      reserved: row.reserved.toString(),
      acceptedAll: row.acceptedAll.toString(),
      reservedAll: row.reservedAll.toString(),
    }));
  }

  async employeeLoad(employeeIds: readonly string[], day: Date) {
    if (!employeeIds.length) return { assignments: [], items: [] };
    const db = this.txHost.tx;
    const assignments = await db.$queryRaw<EmployeeLoadAssignment[]>`
      SELECT pa.employee_id AS "employeeId", pa.id AS "assignmentId", p.id AS "projectId",
        p.name AS "projectName", p.direction_id AS "directionId", pr.id AS "projectRoleId",
        pr.name AS "roleName", pr.specialization_id AS "specializationId",
        pp.id AS "periodId", pp.starts_on AS "startsOn", pp.ends_on AS "endsOn"
      FROM project_assignments pa
      JOIN projects p ON p.id = pa.project_id
      JOIN project_roles pr ON pr.id = pa.project_role_id
      LEFT JOIN LATERAL (
        SELECT id, starts_on, ends_on FROM project_periods
        WHERE project_id = p.id AND starts_on <= ${day}::date AND ends_on >= ${day}::date
        ORDER BY starts_on DESC LIMIT 1
      ) pp ON TRUE
      WHERE pa.employee_id = ANY(${[...employeeIds]}::uuid[]) AND pa.stage = 'CONFIRMED'
        AND pa.valid_from <= ${day}::date AND (pa.valid_to IS NULL OR pa.valid_to > ${day}::date)
      ORDER BY p.name, p.id, pa.id`;
    const periods = [
      ...new Set(assignments.flatMap((a) => (a.periodId ? [a.periodId] : []))),
    ];
    if (!periods.length) return { assignments, items: [] };
    const rows = await db.$queryRaw<
      {
        assignmentId: string;
        scopeItemId: string;
        itemName: string;
        workUnitId: string | null;
        contractPlan: Prisma.Decimal | null;
        allocated: Prisma.Decimal | null;
        accepted: Prisma.Decimal;
        reserved: Prisma.Decimal;
        acceptedAll: Prisma.Decimal;
        reservedAll: Prisma.Decimal;
      }[]
    >`
      WITH accepted AS (
        SELECT a.scope_item_id, a.assignment_id, sum(a.accepted_volume) AS volume
        FROM task_acceptances a
        WHERE a.project_period_id = ANY(${periods}::uuid[]) AND a.scope_item_id IS NOT NULL
        GROUP BY a.scope_item_id, a.assignment_id
      ),
      reserved AS (
        SELECT t.scope_item_id, t.assignment_id, sum(t.planned_volume) AS volume
        FROM tasks t
        WHERE t.project_period_id = ANY(${periods}::uuid[]) AND t.scope_item_id IS NOT NULL
          AND t.status::text = ANY(${OPEN_TASK_STATUSES}) AND t.deleted_at IS NULL
        GROUP BY t.scope_item_id, t.assignment_id
      )
      SELECT sa.assignment_id AS "assignmentId", si.id AS "scopeItemId",
        si.name_snapshot AS "itemName", si.work_unit_id AS "workUnitId",
        si.planned_volume AS "contractPlan", sa.planned_volume AS "allocated",
        COALESCE((SELECT volume FROM accepted x WHERE x.scope_item_id = si.id AND x.assignment_id = sa.assignment_id), 0) AS "accepted",
        COALESCE((SELECT volume FROM reserved x WHERE x.scope_item_id = si.id AND x.assignment_id = sa.assignment_id), 0) AS "reserved",
        COALESCE((SELECT sum(volume) FROM accepted x WHERE x.scope_item_id = si.id), 0) AS "acceptedAll",
        COALESCE((SELECT sum(volume) FROM reserved x WHERE x.scope_item_id = si.id), 0) AS "reservedAll"
      FROM project_scope_item_assignments sa
      JOIN project_scope_items si ON si.id = sa.scope_item_id
      WHERE sa.assignment_id = ANY(${assignments.map((a) => a.assignmentId)}::uuid[])
        AND si.project_period_id = ANY(${periods}::uuid[])
      ORDER BY si.name_snapshot, si.id`;
    const items: EmployeeLoadItem[] = rows.map((row) => ({
      ...row,
      contractPlan: row.contractPlan?.toString() ?? null,
      allocated: row.allocated?.toString() ?? null,
      accepted: row.accepted.toString(),
      reserved: row.reserved.toString(),
      acceptedAll: row.acceptedAll.toString(),
      reservedAll: row.reservedAll.toString(),
    }));
    return { assignments, items };
  }
}
