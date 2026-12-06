import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../platform/errors/domain-error';
import type { RoleDefinition } from '../policy/role-definition';
import { ROLE_ORDER, ROLE_SELECT, toRoleDefinition } from '../policy/role-rows';

/** Роли CRM из базы. Работает внутри текущей транзакции, если она есть. */
@Injectable()
export class RoleDirectory {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  async list(): Promise<RoleDefinition[]> {
    const rows = await this.txHost.tx.role.findMany({
      select: ROLE_SELECT,
      orderBy: ROLE_ORDER,
    });
    return rows.map(toRoleDefinition);
  }

  /** Роль по коду. До PR-R4 роли выдают по коду. */
  async byCode(code: string): Promise<RoleDefinition> {
    const row = await this.txHost.tx.role.findUnique({
      where: { code },
      select: ROLE_SELECT,
    });
    if (!row) throw new DomainError('ROLE_NOT_FOUND', { role: code });
    return toRoleDefinition(row);
  }

  /**
   * Роли по кодам, в порядке кодов. До PR-R4 роли выдают по коду: он есть у системных
   * ролей и ролей по умолчанию.
   */
  async byCodes(codes: readonly string[]): Promise<RoleDefinition[]> {
    const rows = await this.txHost.tx.role.findMany({
      where: { code: { in: [...codes] } },
      select: ROLE_SELECT,
    });
    return codes.map((code) => {
      const row = rows.find((role) => role.code === code);
      if (!row) throw new DomainError('ROLE_NOT_FOUND', { role: code });
      return toRoleDefinition(row);
    });
  }
}
