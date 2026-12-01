import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext, Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { employeesInScope } from './employee-access';
import { loadEditableEmployee } from './employee-record';

/** Что другим модулям нужно знать о сотрудниках. Публичный API модуля (§4.1). */
@Injectable()
export class EmployeesFacade {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Если право не действует на этого сотрудника, ответ такой же, как если бы его не было. */
  async assertInScope(
    access: AccessContext,
    permission: Permission,
    employeeId: string,
  ): Promise<void> {
    const found = await this.txHost.tx.employee.count({
      where: {
        AND: [{ id: employeeId }, employeesInScope(access, permission)],
      },
    });
    if (found === 0) throw new DomainError('NOT_FOUND');
  }

  /** Сотрудник есть, и его карточка не обезличена. */
  async assertEditable(employeeId: string): Promise<void> {
    await loadEditableEmployee(this.txHost.tx, employeeId);
  }
}
