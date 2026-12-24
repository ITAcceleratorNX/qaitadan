import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';

/** Новые базовые условия сотрудника: что нужно, чтобы закрепить их в проектах. */
export interface NewBaseTerm {
  readonly id: string;
  readonly employeeId: string;
  readonly scheme: string;
  readonly reason: string;
}

/** Назначения сотрудника без ставки: сколько получили новую и сколько осталось. */
export interface ProjectRates {
  readonly filled: number;
  readonly missing: number;
}

export interface PaymentTermListener {
  /** До блокировки сотрудника: назначения блокируются раньше него, как при правке команды. */
  lock(employeeId: string): Promise<void>;
  created(access: AccessContext, term: NewBaseTerm): Promise<ProjectRates>;
}

/**
 * Точка интеграции «у сотрудника новые условия → назначения без ставки» (ADR-27 D5).
 * Finance не знает о составе проектов: подписчик (Projects) регистрируется сам. Вызов — в
 * транзакции сохранения условий: ошибка подписчика откатывает и условия.
 */
@Injectable()
export class PaymentTermHook {
  private listener: PaymentTermListener | null = null;
  register(listener: PaymentTermListener) {
    if (this.listener) throw new Error('Payment term listener is already set');
    this.listener = listener;
  }
  async lock(employeeId: string) {
    await this.listener?.lock(employeeId);
  }
  async created(
    access: AccessContext,
    term: NewBaseTerm,
  ): Promise<ProjectRates> {
    return (
      (await this.listener?.created(access, term)) ?? { filled: 0, missing: 0 }
    );
  }
}
