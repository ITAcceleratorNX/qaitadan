import type { TransactionHost } from '@nestjs-cls/transactional';
import type { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  addDays,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';

/**
 * За сколько календарных дней до даты пролонгации ставится задача «Подготовить отчёт и
 * созвон» (ТЗ «Пролонгация и аналитика» §4.1, проектное решение: Asia/Almaty).
 */
export const PROLONGATION_TASK_LEAD_DAYS = 5;

/** Почему автозадачу нельзя поставить: ответственного не назначают случайно (§4.1). */
export type ProlongationBlocker =
  'NO_RESPONSIBLE' | 'SEVERAL_RESPONSIBLE' | 'RESPONSIBLE_WITHOUT_ACCOUNT';

export type PreparationState = 'NOT_STARTED' | 'REPORT_READY' | 'CALL_HELD';

export interface ProlongationOwner {
  readonly employeeId: string;
  readonly userId: string | null;
  readonly fullName: string;
}

export interface ProlongationState {
  readonly periodId: string;
  readonly periodVersion: number;
  readonly seqNo: number;
  readonly projectId: string;
  readonly projectName: string;
  readonly projectStatus: string;
  readonly clientId: string;
  readonly directionId: string;
  readonly directionName: string;
  readonly startsOn: string;
  readonly endsOn: string;
  readonly dueOn: string;
  /** С этой даты задача стоит в задачнике */
  readonly taskFrom: string;
  readonly result: string;
  readonly decidedAt: Date | null;
  readonly refusalReasonName: string | null;
  readonly refusalComment: string | null;
  readonly owner: ProlongationOwner | null;
  readonly blocker: ProlongationBlocker | null;
  readonly preparation: PreparationState;
  readonly notes: ProlongationNotes | null;
  readonly contractVersionId: string | null;
}

export interface ProlongationNotes {
  readonly reportReady: boolean;
  readonly reportComment: string | null;
  readonly reportUrl: string | null;
  readonly callAt: Date | null;
  readonly callEventId: string | null;
  readonly callHeld: boolean;
  readonly callSummary: string | null;
  readonly callFeedback: string | null;
  readonly nextPlan: string | null;
  readonly version: number;
  readonly updatedAt: Date;
}

/** Ответственный — действующее подтверждённое назначение в роли владельца направления. */
export function ownerAssignments(today: string) {
  const date = businessDateToUtc(today);
  return {
    stage: 'CONFIRMED' as const,
    validFrom: { lte: date },
    OR: [{ validTo: null }, { validTo: { gt: date } }],
    employee: { isActive: true, anonymizedAt: null },
  };
}

export function prolongationInclude(today: string) {
  return {
    prolongation: true,
    refusalReason: { select: { name: true } },
    project: {
      select: {
        id: true,
        name: true,
        status: true,
        clientId: true,
        directionId: true,
        direction: { select: { name: true, prolongationOwnerRoleId: true } },
        assignments: {
          where: ownerAssignments(today),
          select: {
            projectRoleId: true,
            employee: { select: { id: true, userId: true, fullName: true } },
          },
        },
      },
    },
  } as const;
}

type Tx = TransactionHost<TransactionalAdapterPrisma>['tx'];
type PeriodWhere = NonNullable<
  Parameters<Tx['projectPeriod']['findMany']>[0]
>['where'];
/** Периоды с данными пролонгации. Тип строки выводится отсюда: без типов Prisma (ADR-12). */
export function prolongationRows(
  tx: Tx,
  where: PeriodWhere,
  today: string,
  take = 500,
) {
  return tx.projectPeriod.findMany({
    where,
    include: prolongationInclude(today),
    orderBy: [{ prolongationDueOn: 'asc' }, { id: 'asc' }],
    take,
  });
}
type Row = Awaited<ReturnType<typeof prolongationRows>>[number];

export function toProlongationState(row: Row): ProlongationState {
  const ownerRole = row.project.direction.prolongationOwnerRoleId;
  const owners = new Map(
    row.project.assignments
      .filter((a) => a.projectRoleId === ownerRole)
      .map((a) => [a.employee.id, a.employee]),
  );
  const [only] = [...owners.values()];
  let blocker: ProlongationBlocker | null = null;
  if (owners.size === 0) blocker = 'NO_RESPONSIBLE';
  else if (owners.size > 1) blocker = 'SEVERAL_RESPONSIBLE';
  else if (!only?.userId) blocker = 'RESPONSIBLE_WITHOUT_ACCOUNT';
  const notes = row.prolongation;
  const dueOn = utcToBusinessDate(row.prolongationDueOn);
  return {
    periodId: row.id,
    periodVersion: row.version,
    seqNo: row.seqNo,
    projectId: row.project.id,
    projectName: row.project.name,
    projectStatus: row.project.status,
    clientId: row.project.clientId,
    directionId: row.project.directionId,
    directionName: row.project.direction.name,
    startsOn: utcToBusinessDate(row.startsOn),
    endsOn: utcToBusinessDate(row.endsOn),
    dueOn,
    taskFrom: addDays(dueOn, -PROLONGATION_TASK_LEAD_DAYS),
    result: row.prolongationResult,
    decidedAt: row.decidedAt,
    refusalReasonName: row.refusalReason?.name ?? null,
    refusalComment: row.refusalComment,
    owner:
      owners.size === 1 && only
        ? { employeeId: only.id, userId: only.userId, fullName: only.fullName }
        : null,
    blocker,
    preparation: notes?.callHeld
      ? 'CALL_HELD'
      : notes?.reportReady
        ? 'REPORT_READY'
        : 'NOT_STARTED',
    notes: notes && {
      reportReady: notes.reportReady,
      reportComment: notes.reportComment,
      reportUrl: notes.reportUrl,
      callAt: notes.callAt,
      callEventId: notes.callEventId,
      callHeld: notes.callHeld,
      callSummary: notes.callSummary,
      callFeedback: notes.callFeedback,
      nextPlan: notes.nextPlan,
      version: notes.version,
      updatedAt: notes.updatedAt,
    },
    contractVersionId: row.contractVersionId,
  };
}

/** Закрытый проект пролонгации не ждёт: задачу не ставят и просрочку не показывают. */
export function isOpenProject(status: string) {
  return status !== 'COMPLETED' && status !== 'TERMINATED';
}

export function isOverdue(state: ProlongationState, today: string) {
  return (
    state.result === 'PENDING' &&
    isOpenProject(state.projectStatus) &&
    state.dueOn < today
  );
}
