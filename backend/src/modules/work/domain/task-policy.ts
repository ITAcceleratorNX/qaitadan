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
    REWORK: ['IN_PROGRESS', 'ON_REVIEW', 'CANCELLED'],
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
/** Версия результата при сдаче (ADR-28 D3). */
export interface SubmissionInput {
  readonly result?: string | null;
  readonly links?: readonly string[];
  readonly quantity?: string | null;
  readonly items?: readonly { readonly durationSeconds?: number | null }[];
  readonly fileIds?: readonly string[];
}
/** Что задача требует от сдачи: единица работ и план учитываемой задачи. */
export interface SubmissionRules {
  readonly workUnitId: string | null;
  readonly tracksDuration: boolean;
  /** План учитываемой задачи; принять больше него нельзя (В1). */
  readonly plannedVolume: string | null;
  readonly counted: boolean;
}
/**
 * Проверяет версию и возвращает сданное количество. Организационная задача — `0`;
 * задача с единицей — положительное количество; единица с длительностью — целое
 * количество и по строке с секундами на каждую штуку.
 */
export function submittedQuantity(
  rules: SubmissionRules,
  input: SubmissionInput,
): string {
  if (!input.result?.trim() && !input.links?.length && !input.fileIds?.length)
    throw new DomainError('TASK_RESULT_REQUIRED');
  if (!rules.workUnitId) {
    if (input.quantity && !new MoneyDecimal(input.quantity).isZero())
      throw new DomainError('TASK_VOLUME_INVALID');
    return '0';
  }
  if (!input.quantity || new MoneyDecimal(input.quantity).lte(0))
    throw new DomainError('TASK_VOLUME_INVALID');
  const quantity = new MoneyDecimal(input.quantity);
  if (rules.tracksDuration) {
    const items = input.items ?? [];
    if (
      !quantity.isInteger() ||
      !quantity.eq(items.length) ||
      items.some((item) => !item.durationSeconds || item.durationSeconds <= 0)
    )
      throw new DomainError('TASK_DURATIONS_REQUIRED');
  }
  if (rules.counted && quantity.gt(rules.plannedVolume ?? 0))
    throw new DomainError('TASK_VOLUME_OVER_PLAN', {
      submitted: quantity.toString(),
      planned: new MoneyDecimal(rules.plannedVolume ?? 0).toString(),
    });
  return quantity.toString();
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
  // «Подготовить отчёт и созвон» ставит пролонгация периода (§4.1), руками — нельзя
  if (type === 'PROLONGATION_REPORT')
    throw new DomainError('TASK_SYSTEM_MANAGED');
  // Задачу стратсессии создаёт и ведёт пункт проекта (ADR-28 D8), руками — нельзя
  if (type === 'STRATEGY_SESSION')
    throw new DomainError(
      parent.requiresStrategySession
        ? 'TASK_SYSTEM_MANAGED'
        : 'STRATEGY_SESSION_NOT_REQUIRED',
    );
}
