import { Injectable } from '@nestjs/common';

export type ProlongationListener = (periodId: string) => Promise<void>;

/**
 * Точка интеграции «пролонгация периода изменилась → автозадача и событие созвона» (ТЗ
 * «Пролонгация и аналитика» §4.1). Projects не знает о задачнике: подписчик (Work)
 * регистрируется сам. Вызов — в той же транзакции под блокировкой проекта: ошибка
 * подписчика откатывает изменение, задача и период не расходятся.
 */
@Injectable()
export class ProlongationHook {
  private listener: ProlongationListener | null = null;
  register(listener: ProlongationListener) {
    if (this.listener) throw new Error('Prolongation listener is already set');
    this.listener = listener;
  }
  async changed(periodId: string) {
    if (this.listener) await this.listener(periodId);
  }
}
