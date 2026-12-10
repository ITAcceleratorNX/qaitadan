import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import type { VolumeFigures } from '../domain/volume-balance';
import {
  type AssignmentState,
  OPEN_TASK_STATUSES,
  TaskVolumeReader,
} from '../application/task-volume.reader';

const NO_TASK = '00000000-0000-0000-0000-000000000000';

/**
 * SQL read-модель задач для объёмов проекта. Projects не импортирует Work (ADR-24):
 * таблицы задач и приёмок читаются напрямую, как в `ScopeFacts`.
 */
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
        paymentTermId: true,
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
      paymentTermId: row.paymentTermId,
    };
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
}
