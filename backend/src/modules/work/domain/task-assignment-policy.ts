import { DomainError } from '../../../platform/errors/domain-error';
/** Кому сверх видеографа постановщик ставит задачи в своём проекте (ТЗ №2 §5). */
export type TaskReach = 'MEMBERS' | 'MARKETING' | 'BY_PROJECT_ROLE';
/**
 * Что разрешают постановщику его права в направлении записи. Кодов ролей CRM здесь нет
 * (ADR-26); роли в проекте — справочник с системными кодами (ADR-4).
 */
export interface TaskActor {
  /** Ставит задачи по любой записи, в том числе вне проектной команды и по сделке. */
  readonly global: boolean;
  /** Ставит задачи в проектах, где назначен. */
  readonly inProject: boolean;
  readonly reach: ReadonlySet<TaskReach>;
  readonly projectRoles: readonly string[];
  readonly member: boolean;
}
export interface TaskRecipient {
  readonly active: boolean;
  readonly projectMember: boolean;
  readonly codes: readonly string[];
}
const SMM_TARGETS = ['VIDEOGRAPHER', 'VIDEO_EDITOR', 'DESIGNER'];
const TARGET_TARGETS = [...SMM_TARGETS, 'WEB_DEVELOPER'];
const MARKETER_TARGETS = [
  'SMM',
  'TARGETOLOGIST',
  'VIDEOGRAPHER',
  'WEB_DEVELOPER',
];
/** ТЗ №2 §5: права постановщика и специализации в проекте проверяются независимо. */
export function canAssignTask(
  actor: TaskActor,
  recipient: TaskRecipient,
  project: boolean,
): boolean {
  if (!recipient.active) return false;
  if (actor.global) return true;
  if (!project || !actor.member || !recipient.projectMember) return false;
  if (!actor.inProject) return false;
  if (actor.reach.has('MEMBERS')) return true;
  const allowed = new Set(['VIDEOGRAPHER']);
  if (actor.reach.has('MARKETING'))
    MARKETER_TARGETS.forEach((c) => allowed.add(c));
  if (actor.reach.has('BY_PROJECT_ROLE')) {
    if (actor.projectRoles.includes('SMM'))
      SMM_TARGETS.forEach((c) => allowed.add(c));
    if (actor.projectRoles.includes('TARGETOLOGIST'))
      TARGET_TARGETS.forEach((c) => allowed.add(c));
  }
  return recipient.codes.some((code) => allowed.has(code));
}
export function assertTaskAssignment(
  actor: TaskActor,
  recipient: TaskRecipient,
  project: boolean,
) {
  if (!canAssignTask(actor, recipient, project))
    throw new DomainError('TASK_ASSIGNMENT_FORBIDDEN');
}
/** После снятия остаётся история, а полученная задача больше не меняется. */
export function assertTaskExecutor(
  own: boolean,
  active: boolean,
  member: boolean,
  hadMembership: boolean,
) {
  if (!own || !active || (hadMembership && !member))
    throw new DomainError('TASK_EXECUTION_FORBIDDEN');
}
