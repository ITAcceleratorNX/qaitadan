import { Injectable, Logger } from '@nestjs/common';

/** Сигнал подписания основного договора (ADR-27): задание запуска уже записано. */
export interface ContractSignedSignal {
  readonly dealId: string;
  readonly contractId: string;
}
export type ContractSignedListener = (
  signal: ContractSignedSignal,
) => Promise<void>;

/**
 * Точка интеграции «договор подписан → запуск проекта». Documents вызывает её после фиксации
 * подписания и ничего не знает о проектах: подписчик регистрируется сам (Projects), поэтому
 * обратной зависимости модулей нет. Ошибка подписчика не отменяет подпись: задание
 * `contract_launches` остаётся и обрабатывается повторно.
 */
@Injectable()
export class ContractSignedHook {
  private readonly logger = new Logger(ContractSignedHook.name);
  private listener: ContractSignedListener | null = null;
  register(listener: ContractSignedListener) {
    if (this.listener)
      throw new Error('Contract signed listener is already set');
    this.listener = listener;
  }
  async notify(signal: ContractSignedSignal) {
    if (!this.listener) return;
    try {
      await this.listener(signal);
    } catch (error) {
      this.logger.error(
        { err: error, dealId: signal.dealId },
        'Project launch after contract signing failed',
      );
    }
  }
}
