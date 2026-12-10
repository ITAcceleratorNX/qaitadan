import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { EmployeeAccountHook } from './employee-account-hook';
import { assertSelectable, claimVersion } from '../../../platform/records';
import {
  EMPLOYEE_SELECT,
  loadEditableEmployee,
  toEmployeeView,
} from './employee-record';

export interface AccountLink {
  readonly version: number;
  /** null — убрать связь. */
  readonly userId: string | null;
}

/**
 * Связь карточки с учётной записью. По ней пользователь видит свои ставку и начисления
 * (область SELF), поэтому меняет её только тот, кто ведёт ставки: иначе администратор
 * связал бы учётную запись с чужой карточкой и увидел чужую ставку (SEC-15).
 *
 * Внешнему исполнителю связь запрещает БД: ck_employees_external_no_account (№29).
 */
@Injectable()
export class EmployeeAccountsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly hook: EmployeeAccountHook,
  ) {}

  change(access: AccessContext, id: string, { version, userId }: AccountLink) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await claimVersion(db.employee, id, version);
      const before = await loadEditableEmployee(db, id);
      await assertSelectable(
        db.user,
        'USER_NOT_AVAILABLE',
        [userId],
        [before.user?.id],
      );
      const after = await db.employee.update({
        where: { id },
        data: { userId },
        select: EMPLOYEE_SELECT,
      });
      if (before.user?.id !== after.user?.id) {
        await this.recordLink(before.user?.id, { from: id, to: null });
        await this.recordLink(after.user?.id, { from: null, to: id });
        if (after.user && after.isActive) await this.hook.linked(after.user.id);
      }
      return toEmployeeView(access, after);
    });
  }

  /** Связь меняет доступ, поэтому пишется у пользователя и видна в журнале доступов. */
  private async recordLink(
    userId: string | undefined,
    employeeId: { from: string | null; to: string | null },
  ): Promise<void> {
    if (!userId) return;
    await this.audit.record({
      action: 'UPDATE',
      entityType: 'User',
      entityId: userId,
      changes: { employeeId },
    });
  }
}
