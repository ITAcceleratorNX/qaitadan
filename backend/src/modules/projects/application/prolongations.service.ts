import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, projectsInScope } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { PageRequest } from '../../../platform/http/page';
import { toPage } from '../../../platform/http/page';
import { Clock } from '../../../platform/time/clock';
import {
  addDays,
  businessDateToUtc,
  toBusinessDate,
} from '../../../platform/time/business-date';
import { assertOpenProject } from '../domain/project-policy';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import { ProlongationHook } from './prolongation-hook';
import {
  isOpenProject,
  isOverdue,
  PROLONGATION_TASK_LEAD_DAYS,
  prolongationRows,
  type ProlongationNotes,
  type ProlongationState,
  toProlongationState,
} from './prolongation-state';

export type ProlongationFilterState =
  'UPCOMING' | 'OVERDUE' | 'BLOCKED' | 'DECIDED';

export interface ProlongationFilter {
  readonly directionId?: string;
  readonly responsibleEmployeeId?: string;
  readonly projectId?: string;
  readonly state?: ProlongationFilterState;
  /** Дата пролонгации — с */
  readonly from?: string;
  /** Дата пролонгации — по */
  readonly to?: string;
}

export interface ReportFields {
  readonly version: number;
  readonly reportReady: boolean;
  readonly reportComment?: string | null;
  readonly reportUrl?: string | null;
}

export interface CallFields {
  readonly version: number;
  readonly callAt?: string | null;
  readonly callHeld: boolean;
  readonly callSummary?: string | null;
  readonly callFeedback?: string | null;
  readonly nextPlan?: string | null;
}

/** Реестру хватает сотен строк: проектов в агентстве десятки, периодов у каждого — несколько. */
const REGISTRY_LIMIT = 500;

/**
 * Пролонгация периода (ТЗ «Пролонгация и аналитика» §4): реестр, карточка, подготовка отчёта
 * и созвон. Итог («Продлён» / «Не продлён») фиксирует ProjectPeriodsService.prolong.
 */
@Injectable()
export class ProlongationsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly hook: ProlongationHook,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  today() {
    return toBusinessDate(this.clock.now());
  }

  async list(
    access: AccessContext,
    filter: ProlongationFilter,
    page: PageRequest,
  ) {
    const today = this.today();
    const where = {
      AND: [
        { project: projectsInScope(access, P.PROLONGATION_READ) },
        ...(filter.directionId
          ? [{ project: { directionId: filter.directionId } }]
          : []),
        ...(filter.projectId ? [{ projectId: filter.projectId }] : []),
        ...(filter.from
          ? [{ prolongationDueOn: { gte: businessDateToUtc(filter.from) } }]
          : []),
        ...(filter.to
          ? [{ prolongationDueOn: { lte: businessDateToUtc(filter.to) } }]
          : []),
      ],
    };
    const rows = await prolongationRows(
      this.txHost.tx,
      where,
      today,
      REGISTRY_LIMIT,
    );
    const items = rows
      .map(toProlongationState)
      .filter(
        (s) =>
          (!filter.responsibleEmployeeId ||
            s.owner?.employeeId === filter.responsibleEmployeeId) &&
          matchesState(s, filter.state, today),
      );
    const start = (page.page - 1) * page.limit;
    const tasks = await this.tasks(
      items.slice(start, start + page.limit).map((s) => s.periodId),
    );
    return toPage(
      items
        .slice(start, start + page.limit)
        .map((s) => view(s, today, tasks.get(s.periodId) ?? null)),
      items.length,
      page,
    );
  }

  async get(access: AccessContext, periodId: string) {
    const today = this.today();
    const state = await this.state(access, periodId, today);
    const tasks = await this.tasks([periodId]);
    return {
      ...view(state, today, tasks.get(periodId) ?? null),
      history: await this.history(periodId),
    };
  }

  saveReport(access: AccessContext, periodId: string, fields: ReportFields) {
    return this.write(access, periodId, fields.version, {
      reportReady: fields.reportReady,
      reportComment: fields.reportComment ?? null,
      reportUrl: fields.reportUrl ?? null,
    });
  }

  saveCall(access: AccessContext, periodId: string, fields: CallFields) {
    if (fields.callHeld && (!fields.callAt || !fields.callSummary?.trim()))
      throw new DomainError('PROLONGATION_CALL_INCOMPLETE');
    return this.write(access, periodId, fields.version, {
      callAt: fields.callAt ? new Date(fields.callAt) : null,
      callHeld: fields.callHeld,
      callSummary: fields.callSummary ?? null,
      callFeedback: fields.callFeedback ?? null,
      nextPlan: fields.nextPlan ?? null,
    });
  }

  /** Состояния периодов для автозадачи: без области доступа, только для фоновой проверки. */
  async candidates(today: string) {
    const rows = await this.txHost.tx.projectPeriod.findMany({
      where: {
        OR: [
          {
            prolongationResult: 'PENDING',
            prolongationDueOn: {
              lte: businessDateToUtc(
                addDays(today, PROLONGATION_TASK_LEAD_DAYS),
              ),
            },
            project: { status: { notIn: ['COMPLETED', 'TERMINATED'] } },
          },
          // Открытая автозадача: итог зафиксирован или проект закрыт — задачу закрывают
          {
            workTasks: {
              some: {
                type: 'PROLONGATION_REPORT',
                status: { in: ['ASSIGNED', 'IN_PROGRESS', 'REWORK'] },
                deletedAt: null,
              },
            },
          },
        ],
      },
      select: { id: true },
      orderBy: { prolongationDueOn: 'asc' },
    });
    return rows.map((r) => r.id);
  }

  /** Состояние периода без области доступа: вызывает подписчик хука и фоновая проверка. */
  async stateOf(periodId: string, today: string) {
    const [row] = await prolongationRows(
      this.txHost.tx,
      { id: periodId },
      today,
      1,
    );
    return row ? toProlongationState(row) : null;
  }

  /** Созвон отмечен проведённым: без него «Продлён» не записывается (переговоры, §4.2). */
  async callHeld(periodId: string) {
    const row = await this.txHost.tx.periodProlongation.findUnique({
      where: { periodId },
      select: { callHeld: true },
    });
    return row?.callHeld === true;
  }

  /** Блокировка проекта периода: порядок блокировок тот же, что у правок проекта. */
  async lockPeriodProject(periodId: string) {
    const rows = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM projects p
      JOIN project_periods pp ON pp.project_id = p.id
      WHERE pp.id = ${periodId}::uuid
      FOR UPDATE OF p`;
    return rows.length > 0;
  }

  async attachCallEvent(periodId: string, eventId: string) {
    await this.txHost.tx.periodProlongation.update({
      where: { periodId },
      data: { callEventId: eventId },
    });
  }

  private async state(access: AccessContext, periodId: string, today: string) {
    const [row] = await prolongationRows(
      this.txHost.tx,
      { id: periodId, project: projectsInScope(access, P.PROLONGATION_READ) },
      today,
      1,
    );
    if (!row) throw new DomainError('NOT_FOUND');
    return toProlongationState(row);
  }

  private async write(
    access: AccessContext,
    periodId: string,
    version: number,
    data: Partial<Omit<ProlongationNotes, 'version' | 'updatedAt'>>,
  ) {
    const ref = await this.projects.period(
      access,
      periodId,
      P.PROLONGATION_WRITE,
    );
    return this.locks.withProject(
      access,
      ref.projectId,
      P.PROLONGATION_WRITE,
      undefined,
      async (project) => {
        assertOpenProject(project.status);
        const today = this.today();
        const before = await this.state(access, periodId, today);
        if (before.result !== 'PENDING')
          throw new DomainError('PROJECT_PERIOD_DECIDED');
        if (
          !(await this.projects.isOwner(
            access,
            project.id,
            project.rules.prolongationOwnerRoleId,
          ))
        )
          throw new DomainError('PROLONGATION_OWNER_REQUIRED');
        if ((before.notes?.version ?? 0) !== version)
          throw new DomainError('CONCURRENT_MODIFICATION');
        const db = this.txHost.tx;
        if (before.notes)
          await db.periodProlongation.update({
            where: { periodId },
            data: {
              ...data,
              updatedById: access.userId,
              version: { increment: 1 },
            },
          });
        else
          await db.periodProlongation.create({
            data: {
              ...data,
              periodId,
              createdById: access.userId,
              updatedById: access.userId,
            },
          });
        await this.hook.changed(periodId);
        const after = await this.state(access, periodId, today);
        await this.audit.recordChange({
          entityType: 'PeriodProlongation',
          entityId: periodId,
          before: before.notes && notesAudit(before.notes),
          after: after.notes ? notesAudit(after.notes) : {},
        });
        const tasks = await this.tasks([periodId]);
        return view(after, today, tasks.get(periodId) ?? null);
      },
    );
  }

  private async tasks(periodIds: string[]) {
    if (periodIds.length === 0) return new Map<string, TaskLink>();
    const rows = await this.txHost.tx.task.findMany({
      where: {
        projectPeriodId: { in: periodIds },
        type: 'PROLONGATION_REPORT',
        deletedAt: null,
      },
      select: { id: true, status: true, dueAt: true, projectPeriodId: true },
    });
    return new Map(
      rows.map((t) => [
        t.projectPeriodId ?? '',
        { id: t.id, status: t.status, dueAt: t.dueAt },
      ]),
    );
  }

  /** История: правки периода, подготовки и итога. Автор — по имени, без личных полей. */
  private async history(periodId: string) {
    const rows = await this.txHost.tx.auditLog.findMany({
      where: {
        entityId: periodId,
        entityType: { in: ['ProjectPeriod', 'PeriodProlongation'] },
      },
      orderBy: { id: 'desc' },
      take: 100,
      select: {
        id: true,
        occurredAt: true,
        action: true,
        entityType: true,
        actorUserId: true,
        changes: true,
      },
    });
    const actors = await this.txHost.tx.user.findMany({
      where: {
        id: {
          in: rows.flatMap((r) => (r.actorUserId ? [r.actorUserId] : [])),
        },
      },
      select: { id: true, fullName: true },
    });
    const names = new Map(actors.map((u) => [u.id, u.fullName]));
    return rows.map((r) => ({
      id: r.id.toString(),
      occurredAt: r.occurredAt,
      action: r.action,
      subject: r.entityType === 'ProjectPeriod' ? 'PERIOD' : 'PREPARATION',
      actorName: r.actorUserId ? (names.get(r.actorUserId) ?? null) : null,
      fields: Object.keys(asObject(r.changes)).sort(),
    }));
  }
}

export interface TaskLink {
  readonly id: string;
  readonly status: string;
  readonly dueAt: Date | null;
}

function matchesState(
  s: ProlongationState,
  state: ProlongationFilterState | undefined,
  today: string,
) {
  switch (state) {
    case 'UPCOMING':
      return (
        s.result === 'PENDING' &&
        isOpenProject(s.projectStatus) &&
        !isOverdue(s, today)
      );
    case 'OVERDUE':
      return isOverdue(s, today);
    case 'BLOCKED':
      return s.result === 'PENDING' && s.blocker !== null;
    case 'DECIDED':
      return s.result !== 'PENDING';
    default:
      return true;
  }
}

function view(s: ProlongationState, today: string, task: TaskLink | null) {
  const { owner, notes, ...rest } = s;
  return {
    ...rest,
    responsible: owner && {
      employeeId: owner.employeeId,
      fullName: owner.fullName,
    },
    overdue: isOverdue(s, today),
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
    task,
  };
}

function notesAudit(n: ProlongationNotes) {
  return {
    reportReady: n.reportReady,
    reportComment: n.reportComment,
    reportUrl: n.reportUrl,
    callAt: n.callAt?.toISOString() ?? null,
    callHeld: n.callHeld,
    callSummary: n.callSummary,
    callFeedback: n.callFeedback,
    nextPlan: n.nextPlan,
  };
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
