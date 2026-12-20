import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
  type WorkAnchor,
  projectsInScope,
  ownProjectAssignment,
} from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { claimVersion } from '../../../platform/records';
import { SalesFacade } from '../../sales';
import { StrategySessions } from './strategy-sessions';
import { ProlongationsService } from './prolongations.service';
import { TaskVolumeReader } from './task-volume.reader';
import { assertReservable, volumeBalance } from '../domain/volume-balance';
export interface WorkProject {
  readonly id: string;
  readonly projectId: string;
  readonly dealId: string;
  readonly clientId: string;
  readonly directionId: string;
  readonly name: string;
  readonly status: string;
  readonly actorMember: boolean;
  readonly actorProjectRoles: readonly string[];
  readonly requiresStrategySession: boolean;
}
/** Только контекст работы без цен. Порядок блокировок: сделка → проект → дочерняя запись. */
@Injectable()
export class ProjectWorkFacade {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly sales: SalesFacade,
    private readonly sessions: StrategySessions,
    private readonly volumes: TaskVolumeReader,
    private readonly prolongations: ProlongationsService,
  ) {}
  /** Периоды, которым нужна или у которых открыта автозадача пролонгации (§4.1). */
  prolongationCandidates(today: string) {
    return this.prolongations.candidates(today);
  }
  /** Блокирует проект периода (FOR UPDATE) до конца транзакции; false — периода нет. */
  lockProlongationPeriod(periodId: string) {
    return this.prolongations.lockPeriodProject(periodId);
  }
  /** Состояние пролонгации периода: ответственный, блокер, подготовка и созвон. */
  prolongationState(periodId: string, today: string) {
    return this.prolongations.stateOf(periodId, today);
  }
  /** Событие созвона в календаре создано: ссылка на него — у подготовки периода. */
  attachProlongationCall(periodId: string, eventId: string) {
    return this.prolongations.attachCallEvent(periodId, eventId);
  }
  /** Пункты стратсессий организатора, заблокированные до конца транзакции (ADR-28 D8). */
  strategySessionsOwnedBy(userId: string) {
    return this.sessions.lockOwnedBy(userId);
  }
  /** Пункт стратсессии проекта (D8). Вызывается под блокировкой проекта (`claim`). */
  strategySession(projectId: string) {
    return this.sessions.find(projectId);
  }
  /** Событие назначено: REQUIRED → SCHEDULED; второе событие — STRATEGY_SESSION_EXISTS. */
  attachStrategyEvent(projectId: string, eventId: string) {
    return this.sessions.attach(projectId, eventId);
  }
  /** Событие пункта проведено: SCHEDULED → HELD. Прочие события пункт не меняют. */
  markStrategyHeld(projectId: string, eventId: string, actorId: string) {
    return this.sessions.held(actorId, projectId, eventId);
  }
  /** Событие пункта отменено: пункт снова ждёт назначения. */
  releaseStrategyEvent(projectId: string, eventId: string) {
    return this.sessions.cancelled(projectId, eventId);
  }
  /**
   * Назначение исполнителя учитываемой задачи (ADR-28 D1): действующее на дату и с
   * распределением позиции. Вызывается под блокировкой проекта.
   */
  allocation(
    projectId: string,
    scopeItemId: string,
    employeeId: string,
    assignmentId: string | null | undefined,
    day: Date,
  ) {
    return this.volumes.allocation(
      projectId,
      scopeItemId,
      employeeId,
      assignmentId,
      day,
    );
  }
  /** Состояние назначения и закреплённые условия оплаты на дату. */
  assignment(id: string, day: Date) {
    return this.volumes.assignment(id, day);
  }
  /** Согласующий выезда по умолчанию: SMM проекта с учётной записью (ADR-28 D7). */
  shootApprover(projectId: string, day: Date) {
    return this.volumes.shootApprover(projectId, day);
  }
  periodStarted(periodId: string, day: Date) {
    return this.volumes.periodStarted(periodId, day);
  }
  /**
   * Проверка резерва (ADR-28 D2): принятое и резерв с новым планом не больше
   * персонального и договорного плана. Только под блокировкой проекта.
   */
  async assertReservable(
    scopeItemId: string,
    assignmentId: string,
    planned: string,
    taskId?: string,
  ) {
    assertReservable(
      await this.volumes.figures(scopeItemId, assignmentId, taskId),
      planned,
    );
  }
  /**
   * Загрузка сотрудников на дату (ADR-28 D5): назначения с периодом и позиции с остатками.
   * Права проверяет вызывающий по `workload.read`.
   */
  async employeeLoad(employeeIds: readonly string[], day: Date) {
    const { assignments, items } = await this.volumes.employeeLoad(
      employeeIds,
      day,
    );
    return {
      assignments,
      items: items.map((item) => ({ ...item, ...volumeBalance(item) })),
    };
  }
  /** Распределения периода с остатками для формы постановки задачи. */
  async allocationVolumes(
    projectId: string,
    periodId: string | null,
    day: Date,
  ) {
    const rows = await this.volumes.allocations(projectId, periodId, null, day);
    return rows.map((row) => ({ ...row, ...volumeBalance(row) }));
  }
  /** Остатки позиции по назначению для формы постановки и экранов. */
  async balance(scopeItemId: string, assignmentId: string) {
    return volumeBalance(await this.volumes.figures(scopeItemId, assignmentId));
  }
  read(access: AccessContext, id: string, permission: Permission) {
    return this.context(access, id, permission);
  }
  /**
   * Карточки каких проектов читатель может открыть (просмотр или объёмы): остальные
   * интерфейс показывает без ссылки. «Только ссылка для учёта» карточку не открывает.
   */
  async linkable(access: AccessContext, ids: readonly string[]) {
    if (ids.length === 0) return new Set<string>();
    const scopes = [
      projectsInScope(access, P.PROJECT_READ),
      projectsInScope(access, P.PROJECT_SCOPE_READ),
    ];
    // Внутри OR Prisma отбрасывает {}: неограниченная область — сразу без условия
    const visible = scopes.some((where) => Object.keys(where).length === 0)
      ? {}
      : { OR: scopes };
    const rows = await this.txHost.tx.project.findMany({
      where: { AND: [{ id: { in: [...ids] } }, visible] },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }
  async claim(
    access: AccessContext,
    ref: Pick<WorkProject, 'id' | 'dealId'>,
    permission: Permission,
  ) {
    await this.sales.claimProjectDeal(access, ref.dealId, ref.id, permission);
    await claimVersion(this.txHost.tx.project, ref.id);
    return this.context(access, ref.id, permission);
  }
  async claimChild(
    access: AccessContext,
    id: string,
    dealId: string,
    anchor: WorkAnchor,
  ) {
    await this.sales.claimWorkDeal(access, dealId, anchor);
    await claimVersion(this.txHost.tx.project, id);
    return this.context(access, id);
  }
  async scope(
    projectId: string,
    periodId?: string | null,
    scopeId?: string | null,
  ) {
    const db = this.txHost.tx;
    if (
      periodId &&
      !(await db.projectPeriod.count({ where: { id: periodId, projectId } }))
    )
      throw new DomainError('TASK_SOURCE_INVALID');
    if (!scopeId) return null;
    const item = await db.projectScopeItem.findFirst({
      where: { id: scopeId, projectId, projectPeriodId: periodId ?? '' },
      select: { id: true, workUnitId: true },
    });
    if (!item) throw new DomainError('TASK_SOURCE_INVALID');
    return item;
  }
  private async context(
    access: AccessContext,
    id: string,
    permission?: Permission,
  ): Promise<WorkProject> {
    const row = await this.txHost.tx.project.findFirst({
      where: {
        AND: [{ id }, permission ? projectsInScope(access, permission) : {}],
      },
      select: {
        id: true,
        dealId: true,
        clientId: true,
        directionId: true,
        name: true,
        status: true,
        direction: { select: { requiresStrategySession: true } },
        assignments: {
          where: ownProjectAssignment(access),
          select: {
            projectRole: { select: { code: true, specializationId: true } },
            employee: {
              select: {
                specializations: { select: { specializationId: true } },
              },
            },
          },
        },
      },
    });
    if (!row) throw new DomainError('NOT_FOUND');
    const { assignments, direction, ...project } = row;
    return {
      ...project,
      projectId: row.id,
      actorMember: assignments.length > 0,
      actorProjectRoles: assignments
        .filter(
          (a) =>
            !a.projectRole.specializationId ||
            a.employee.specializations.some(
              (s) => s.specializationId === a.projectRole.specializationId,
            ),
        )
        .map((a) => a.projectRole.code),
      requiresStrategySession: direction.requiresStrategySession,
    };
  }
}
