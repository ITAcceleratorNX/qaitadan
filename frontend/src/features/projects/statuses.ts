import type { Tone } from '../../shared/ui/Feedback';
import type { Project, ProjectStatus } from './api';

/** Цвет статуса в реестре и карточке. */
export const STATUS_TONE: Record<ProjectStatus, Tone> = {
  TEAM_FORMING: 'info',
  PREPARATION: 'warning',
  ACTIVE: 'success',
  ON_HOLD: 'neutral',
  COMPLETED: 'neutral',
  TERMINATED: 'danger',
};

/**
 * Ручные переходы — те же, что проверяет backend (project-policy.ts). Подготовка — только у
 * направлений со стратсессией. Условия перехода в работу проверяет сервер и объясняет отказ.
 */
const TRANSITIONS: Record<ProjectStatus, readonly ProjectStatus[]> = {
  TEAM_FORMING: ['PREPARATION', 'ACTIVE', 'ON_HOLD', 'TERMINATED'],
  PREPARATION: ['ACTIVE', 'ON_HOLD', 'TERMINATED'],
  ACTIVE: ['ON_HOLD', 'COMPLETED', 'TERMINATED'],
  ON_HOLD: ['PREPARATION', 'ACTIVE', 'COMPLETED', 'TERMINATED'],
  COMPLETED: [],
  TERMINATED: [],
};

export function nextStatuses(project: Project): ProjectStatus[] {
  if (!project.status) return [];
  return TRANSITIONS[project.status].filter(
    (status) =>
      status !== 'PREPARATION' || project.rules?.requiresStrategySession,
  );
}

export const isClosed = (project: Project) =>
  project.status === 'COMPLETED' || project.status === 'TERMINATED';
