import { Injectable } from '@nestjs/common';

export type EmployeeAccountListener = (userId: string) => Promise<void>;

/**
 * Точка интеграции «у пользователя появилась действующая карточка сотрудника»: связали
 * учётную запись или вернули карточку из архива. Справочник не знает о задачнике:
 * подписчик (Work) регистрируется сам. Вызов идёт в транзакции изменения карточки, и
 * ошибка подписчика откатывает её (ADR-28 D8).
 */
@Injectable()
export class EmployeeAccountHook {
  private listener: EmployeeAccountListener | null = null;
  register(listener: EmployeeAccountListener) {
    if (this.listener)
      throw new Error('Employee account listener is already set');
    this.listener = listener;
  }
  async linked(userId: string) {
    if (this.listener) await this.listener(userId);
  }
}
