import type { TaskStatus } from '../domain/task-policy';

export interface StrategyTaskState {
  readonly id: string;
  readonly status: TaskStatus;
  readonly assignerUserId: string;
  readonly assigneeEmployeeId: string;
}

/** Строки системной задачи стратсессии (ADR-28 D8); все методы — в транзакции пункта. */
export abstract class StrategyTaskStore {
  abstract find(projectId: string): Promise<StrategyTaskState | null>;
  /** Карточка сотрудника пользователя: исполнитель задачи — карточка, не учётная запись. */
  abstract employeeOf(userId: string): Promise<string | null>;
  abstract create(
    projectId: string,
    ownerUserId: string,
    employeeId: string,
  ): Promise<StrategyTaskState>;
  /** Переход статуса с записью истории. */
  abstract move(
    task: StrategyTaskState,
    to: TaskStatus,
    actorId: string,
  ): Promise<StrategyTaskState>;
  /** Новый организатор: постановщик и исполнитель, статус — «Поставлена». */
  abstract reassign(
    task: StrategyTaskState,
    ownerUserId: string,
    employeeId: string,
    actorId: string,
  ): Promise<StrategyTaskState>;
  /** Проведение: версия результата без объёма и приёмка организатором. */
  /** Закрыть системную задачу: версия без объёма с текстом result и приёмка постановщиком. */
  abstract complete(
    task: StrategyTaskState,
    actorId: string,
    at: Date,
    result?: string,
  ): Promise<StrategyTaskState>;
}
