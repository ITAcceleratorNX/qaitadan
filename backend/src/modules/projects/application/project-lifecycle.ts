import { Injectable } from '@nestjs/common';
import { automaticStatus, type LifecycleFacts } from '../domain/project-policy';
import { ProjectRepository } from './project.repository';
import type { ProjectRecord } from './project.types';
import { StrategySessions } from './strategy-sessions';

export function lifecycleFacts(project: ProjectRecord): LifecycleFacts {
  return {
    requiresStrategySession: project.rules.requiresStrategySession,
    hasResponsible: project.responsibleUserId !== null,
    teamConfirmed: project.teamConfirmedAt !== null,
    strategySessionHeld: project.strategySessionHeld,
  };
}

/**
 * Автоматические переходы жизненного цикла (ADR-27, D2) и пункт стратсессии. Вызывается в транзакции изменения,
 * которое могло выполнить последнее условие; аудит пишет вызывающий — одной записью.
 */
@Injectable()
export class ProjectLifecycle {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly sessions: StrategySessions,
  ) {}
  async advance(actorId: string, project: ProjectRecord) {
    // Пункт стратсессии появляется вместе с ответственным (D8)
    await this.sessions.sync(project);
    const next = automaticStatus(project.status, lifecycleFacts(project));
    if (next) await this.projects.update(actorId, project.id, { status: next });
  }
}
