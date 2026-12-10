import { Injectable } from '@nestjs/common';
import type { StrategySessionRecord } from './strategy-session.types';

export type StrategySessionListener = (
  before: StrategySessionRecord | null,
  after: StrategySessionRecord,
) => Promise<void>;

/**
 * Точка интеграции «пункт стратсессии изменился → системная задача» (ADR-28 D8). Projects
 * не знает о задачнике: подписчик (Work) регистрируется сам, обратной зависимости модулей
 * нет. Вызов идёт в той же транзакции под блокировкой проекта, и ошибка подписчика
 * откатывает изменение пункта: задача и пункт не расходятся.
 */
@Injectable()
export class StrategySessionHook {
  private listener: StrategySessionListener | null = null;
  register(listener: StrategySessionListener) {
    if (this.listener)
      throw new Error('Strategy session listener is already set');
    this.listener = listener;
  }
  async changed(
    before: StrategySessionRecord | null,
    after: StrategySessionRecord,
  ) {
    if (this.listener) await this.listener(before, after);
  }
}
