import { Injectable, Logger } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';

/** Сигнал подписания основного договора (ADR-27, контракт интеграции — integration/contract-signed.md). */
export interface ContractSignedSignal {
  readonly dealId: string;
  readonly contractId: string;
  readonly contractVersionId: string;
  readonly signedById: string;
  /** Бизнес-дата подписания */
  readonly signedOn: string;
}
export interface LaunchProblem {
  readonly code: string;
  readonly itemId?: string;
}
export type ProjectLaunchOutcome =
  | { readonly status: 'CREATED' | 'EXISTS'; readonly projectId: string }
  | { readonly status: 'BLOCKED'; readonly problems: readonly LaunchProblem[] };
export type ContractSignedListener = (
  access: AccessContext,
  signal: ContractSignedSignal,
) => Promise<ProjectLaunchOutcome>;

/**
 * Точка интеграции «договор подписан → запуск проекта». Documents вызывает её после фиксации
 * подписания и ничего не знает о проектах: подписчик регистрируется сам (Projects), поэтому
 * обратной зависимости модулей нет. Ошибка подписчика не отменяет подпись: она уже
 * зафиксирована, а проект попадает в очередь «Ожидают запуска».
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
  async notify(
    access: AccessContext,
    signal: ContractSignedSignal,
  ): Promise<ProjectLaunchOutcome | null> {
    if (!this.listener) return null;
    try {
      return await this.listener(access, signal);
    } catch (error) {
      this.logger.error(
        { err: error, dealId: signal.dealId },
        'Project launch after contract signing failed',
      );
      return { status: 'BLOCKED', problems: [{ code: 'INTERNAL' }] };
    }
  }
}
