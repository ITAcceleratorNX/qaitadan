import { DomainError } from '../../../platform/errors/domain-error';
import { MoneyDecimal } from '../../../platform/money/money';
export type TaskStatus =
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'ON_REVIEW'
  | 'REWORK'
  | 'ACCEPTED'
  | 'CANCELLED';
export type TaskType =
  'GENERAL' | 'PROLONGATION_REPORT' | 'PROLONGATION_CALL' | 'STRATEGY_SESSION';
export interface WorkBinding {
  readonly projectId?: string | null;
  readonly dealId?: string | null;
  readonly projectPeriodId?: string | null;
  readonly scopeItemId?: string | null;
}
export function assertWorkBinding(binding: WorkBinding) {
  if (
    !!binding.projectId === !!binding.dealId ||
    (binding.scopeItemId && !binding.projectPeriodId) ||
    (binding.projectPeriodId && !binding.projectId)
  )
    throw new DomainError('WORK_BINDING_INVALID');
}
export function assertTaskTransition(from: TaskStatus, to: TaskStatus) {
  const allowed: Readonly<Record<TaskStatus, readonly TaskStatus[]>> = {
    ASSIGNED: ['IN_PROGRESS'],
    IN_PROGRESS: ['ON_REVIEW', 'CANCELLED'],
    ON_REVIEW: ['REWORK', 'ACCEPTED', 'CANCELLED'],
    REWORK: ['ON_REVIEW', 'CANCELLED'],
    ACCEPTED: [],
    CANCELLED: [],
  };
  if (!allowed[from].includes(to))
    throw new DomainError('TASK_TRANSITION_INVALID');
}
export function assertTaskDeletable(status: TaskStatus) {
  if (status !== 'ASSIGNED') throw new DomainError('TASK_DELETE_FORBIDDEN');
}
export function assertTaskOpen(status: TaskStatus) {
  if (status === 'ACCEPTED' || status === 'CANCELLED')
    throw new DomainError('TASK_CLOSED');
}
export function assertTaskReason(reason: string | null | undefined) {
  if (!reason?.trim()) throw new DomainError('TASK_REASON_REQUIRED');
}
export function assertTaskVolume(
  volume: string | null | undefined,
  unit: string | null | undefined,
) {
  if (
    volume !== undefined &&
    volume !== null &&
    (!unit || new MoneyDecimal(volume).lte(0))
  )
    throw new DomainError('TASK_VOLUME_INVALID');
}
export function acceptedVolume(unit: string | null, volume?: string): string {
  if (!unit) {
    if (volume !== undefined && !new MoneyDecimal(volume).isZero())
      throw new DomainError('TASK_VOLUME_INVALID');
    return '0';
  }
  if (volume === undefined || new MoneyDecimal(volume).lte(0))
    throw new DomainError('TASK_VOLUME_INVALID');
  return new MoneyDecimal(volume).toString();
}

export function assertTaskKind(
  type: TaskType | undefined,
  parent: { projectId: string | null; requiresStrategySession: boolean },
  periodId?: string | null,
) {
  if (type && type !== 'GENERAL' && !parent.projectId)
    throw new DomainError('TASK_SOURCE_INVALID');
  if (
    (type === 'PROLONGATION_REPORT' || type === 'PROLONGATION_CALL') &&
    !periodId
  )
    throw new DomainError('TASK_SOURCE_INVALID');
  if (type === 'STRATEGY_SESSION' && !parent.requiresStrategySession)
    throw new DomainError('STRATEGY_SESSION_NOT_REQUIRED');
}
