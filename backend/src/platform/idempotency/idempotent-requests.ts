import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../errors/domain-error';
import { requestFingerprint } from './request-fingerprint';

export interface IdempotentRequest {
  readonly actorId: string;
  /** Действие и его объект: один ключ в разных действиях — разные запросы. */
  readonly operation: string;
  /** Без ключа действие выполняется обычной транзакцией. */
  readonly key?: string;
  /** Тело запроса без самого ключа. */
  readonly body: unknown;
}

/**
 * Что вернуть при повторе: только ссылки. Сумм и имён здесь нет — вызывающий читает их заново
 * по текущим правам, поэтому повтор не покажет того, к чему доступ уже отозван.
 */
export type RequestResult = Readonly<
  Record<string, string | number | readonly string[]>
>;

/**
 * Повтор запроса с тем же ключом возвращает прежний результат и ничего не записывает (ADR-35).
 * Ключ сохраняется в одной транзакции с действием: если действие не удалось, повтор выполнит
 * его снова. Одновременный повтор ждёт первый запрос на advisory-блокировке.
 */
@Injectable()
export class IdempotentRequests {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  run<T extends RequestResult>(
    { actorId, operation, key, body }: IdempotentRequest,
    action: () => Promise<T>,
  ): Promise<T> {
    if (key === undefined) return this.txHost.withTransaction(action);
    const requestHash = requestFingerprint(body);
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      const lock = `idempotency:${actorId}:${operation}:${key}`;
      await db.$queryRaw`
        SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
      const saved = await db.idempotentRequest.findUnique({
        where: { actorId_operation_key: { actorId, operation, key } },
      });
      if (saved) {
        if (saved.requestHash !== requestHash)
          throw new DomainError('IDEMPOTENCY_KEY_REUSED');
        return saved.result as T;
      }
      const result = await action();
      await db.idempotentRequest.create({
        data: { actorId, operation, key, requestHash, result },
      });
      return result;
    });
  }
}
