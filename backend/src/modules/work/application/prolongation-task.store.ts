import type { StrategyTaskState } from './strategy-task.store';

export interface ProlongationTaskState extends StrategyTaskState {
  readonly dueAt: Date | null;
}

export interface ProlongationTaskSource {
  readonly periodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly ownerUserId: string;
  readonly ownerEmployeeId: string;
  readonly dueAt: Date;
}

export interface CallEventSource {
  readonly projectId: string;
  readonly clientId: string;
  readonly projectName: string;
  readonly ownerUserId: string;
  readonly startsAt: Date;
}

/**
 * Строки автозадачи «Подготовить отчёт и созвон» и события созвона (ТЗ «Пролонгация и
 * аналитика» §4.1). Переходы, смену исполнителя и закрытие выполняет StrategyTaskStore:
 * они одинаковы у системных задач. Все методы — в транзакции под блокировкой проекта.
 */
export abstract class ProlongationTaskStore {
  abstract find(periodId: string): Promise<ProlongationTaskState | null>;
  abstract create(
    source: ProlongationTaskSource,
  ): Promise<ProlongationTaskState>;
  abstract setDue(
    task: ProlongationTaskState,
    dueAt: Date,
    actorId: string,
  ): Promise<ProlongationTaskState>;
  /** Событие созвона в календаре проекта с ответственным-участником. */
  abstract createCallEvent(source: CallEventSource): Promise<string>;
  /** Перенос созвона: то же событие, новое время. false — событие закрыто или отменено. */
  abstract moveCallEvent(
    eventId: string,
    startsAt: Date,
    actorId: string,
  ): Promise<{ before: Date; after: Date } | null>;
}
