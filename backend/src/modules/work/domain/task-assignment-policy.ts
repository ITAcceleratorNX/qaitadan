import { DomainError } from '../../../platform/errors/domain-error';
export interface TaskActor {
  readonly roles: readonly string[];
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
export function isGlobalTaskActor(actor: TaskActor): boolean {
  return actor.roles.some((r) => r === 'CEO' || r === 'OPERATIONS_DIRECTOR');
}
/** ТЗ №2 §5: роли пользователя и специализации в проекте проверяются независимо. */
export function canAssignTask(
  actor: TaskActor,
  recipient: TaskRecipient,
  project: boolean,
): boolean {
  if (!recipient.active) return false;
  if (isGlobalTaskActor(actor)) return true;
  if (!project || !actor.member || !recipient.projectMember) return false;
  if (
    !actor.roles.some((r) =>
      ['TEAM_LEAD', 'OPERATIONS_MARKETER', 'PERFORMER'].includes(r),
    )
  )
    return false;
  if (actor.roles.includes('TEAM_LEAD')) return true;
  const allowed = new Set(['VIDEOGRAPHER']);
  if (actor.roles.includes('OPERATIONS_MARKETER'))
    MARKETER_TARGETS.forEach((c) => allowed.add(c));
  if (actor.roles.includes('PERFORMER')) {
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
