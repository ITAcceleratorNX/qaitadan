import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import type { ProjectRecord } from './project.types';
import { StrategySessionHook } from './strategy-session-hook';

export type {
  StrategySessionRecord,
  StrategySessionStatus,
} from './strategy-session.types';
import type { StrategySessionRecord } from './strategy-session.types';
const SELECT = {
  projectId: true,
  status: true,
  ownerUserId: true,
  eventId: true,
  heldAt: true,
  heldById: true,
  version: true,
} as const;

/**
 * Пункт «Стратсессия» проекта (ADR-27 D8). Все методы — внутри транзакции, которая уже
 * заблокировала проект: строка пункта меняется только под этой блокировкой.
 */
@Injectable()
export class StrategySessions {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
    private readonly hook: StrategySessionHook,
  ) {}
  find(projectId: string): Promise<StrategySessionRecord | null> {
    return this.txHost.tx.projectStrategySession.findUnique({
      where: { projectId },
      select: SELECT,
    });
  }
  /**
   * Пункты организатора под блокировкой строк: их переходы ждут, пока задачник догонит
   * пункт после привязки карточки сотрудника (ADR-28 D8).
   */
  async lockOwnedBy(userId: string): Promise<StrategySessionRecord[]> {
    const rows = await this.txHost.tx.$queryRaw<{ project_id: string }[]>`
      SELECT project_id FROM project_strategy_sessions
      WHERE owner_user_id = ${userId}::uuid ORDER BY project_id FOR UPDATE`;
    return this.txHost.tx.projectStrategySession.findMany({
      where: { projectId: { in: rows.map((r) => r.project_id) } },
      orderBy: { projectId: 'asc' },
      select: SELECT,
    });
  }
  /**
   * Пункт появляется вместе с ответственным проекта, где стратсессия обязательна. Смена
   * ответственного до проведения меняет и организатора.
   */
  async sync(project: ProjectRecord) {
    if (!project.rules.requiresStrategySession || !project.responsibleUserId)
      return;
    const before = await this.find(project.id);
    if (!before) {
      const created = await this.txHost.tx.projectStrategySession.create({
        data: { projectId: project.id, ownerUserId: project.responsibleUserId },
        select: SELECT,
      });
      await this.record(null, created);
      await this.hook.changed(null, created);
      return;
    }
    if (
      before.status === 'HELD' ||
      before.ownerUserId === project.responsibleUserId
    )
      return;
    await this.change(before, {
      ownerUserId: project.responsibleUserId,
    });
  }
  /** Назначение: событие пункта одно, перенос меняет его же, а не создаёт новое. */
  async attach(projectId: string, eventId: string) {
    const before = await this.find(projectId);
    if (!before) throw new DomainError('STRATEGY_SESSION_OWNER_REQUIRED');
    if (before.eventId !== null || before.status !== 'REQUIRED')
      throw new DomainError('STRATEGY_SESSION_EXISTS');
    return this.change(before, { status: 'SCHEDULED', eventId });
  }
  /** Проведение события пункта отмечает пункт «Проведена». */
  async held(actorId: string, projectId: string, eventId: string) {
    const before = await this.find(projectId);
    if (before?.eventId !== eventId || before.status !== 'SCHEDULED') return;
    await this.change(before, {
      status: 'HELD',
      heldAt: this.clock.now(),
      heldById: actorId,
    });
  }
  /** Отмена возвращает пункт к назначению; отменённое событие остаётся в истории. */
  async cancelled(projectId: string, eventId: string) {
    const before = await this.find(projectId);
    if (before?.eventId !== eventId || before.status !== 'SCHEDULED') return;
    await this.change(before, { status: 'REQUIRED', eventId: null });
  }
  private async change(
    before: StrategySessionRecord,
    data: Partial<
      Pick<
        StrategySessionRecord,
        'status' | 'ownerUserId' | 'eventId' | 'heldAt' | 'heldById'
      >
    >,
  ) {
    const after = await this.txHost.tx.projectStrategySession.update({
      where: { projectId: before.projectId, version: before.version },
      data: { ...data, version: { increment: 1 } },
      select: SELECT,
    });
    await this.record(before, after);
    await this.hook.changed(before, after);
    return after;
  }
  private record(
    before: StrategySessionRecord | null,
    after: StrategySessionRecord,
  ) {
    const state = (row: StrategySessionRecord) => ({
      status: row.status,
      ownerUserId: row.ownerUserId,
      eventId: row.eventId,
      heldAt: row.heldAt,
      heldById: row.heldById,
    });
    return this.audit.recordChange({
      entityType: 'ProjectStrategySession',
      entityId: after.projectId,
      before: before && state(before),
      after: state(after),
    });
  }
}
