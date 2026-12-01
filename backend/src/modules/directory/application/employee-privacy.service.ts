import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { claimVersion } from '../../../platform/records';
import { Clock } from '../../../platform/time/clock';
import {
  EMPLOYEE_SELECT,
  PERSONAL_AUDIT_FIELDS,
  loadEditableEmployee,
  toEmployeeView,
} from './employee-record';

/** По началу id обезличенных сотрудников можно различить в истории. */
const anonymousName = (id: string) =>
  `Обезличенный сотрудник ${id.slice(0, 8)}`;

/**
 * Обезличивание по запросу человека (§12.4). Стираются ФИО, контакты, заметки, ссылка на
 * согласие и связь с учётной записью — и в карточке, и в журнале. Назначения, условия оплаты
 * и начисления остаются. Отменить действие нельзя, поэтому карточка должна быть в архиве.
 *
 * Сама учётная запись (имя и email в users) не меняется: см. §19.2 №17 плана.
 */
@Injectable()
export class EmployeePrivacyService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  /** reason — основание, например заявление. Персональных данных в нём быть не должно. */
  anonymize(access: AccessContext, id: string, reason: string) {
    return this.txHost.withTransaction(async () => {
      const db = this.txHost.tx;
      await claimVersion(db.employee, id);
      const { isActive } = await loadEditableEmployee(db, id);
      if (isActive) throw new DomainError('EMPLOYEE_ACTIVE');

      const anonymizedAt = this.clock.now();
      const anonymized = await db.employee.update({
        where: { id },
        data: {
          fullName: anonymousName(id),
          email: null,
          phone: null,
          notes: null,
          consentDocumentRef: null,
          userId: null,
          anonymizedAt,
          anonymizedById: access.userId,
        },
        select: EMPLOYEE_SELECT,
      });

      await this.audit.eraseFields('Employee', id, PERSONAL_AUDIT_FIELDS);
      await this.audit.eraseReferences('User', 'employeeId', id);
      // recordChange() снова записал бы прежние значения
      await this.audit.record({
        action: 'UPDATE',
        entityType: 'Employee',
        entityId: id,
        changes: {
          anonymizedAt: { from: null, to: anonymizedAt.toISOString() },
        },
        reason,
      });
      return toEmployeeView(access, anonymized);
    });
  }
}
