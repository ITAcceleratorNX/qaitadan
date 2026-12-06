import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../platform/errors/domain-error';
import type { RoleDefinition } from '../policy/role-definition';
import { ROLE_ORDER, ROLE_SELECT, toRoleDefinition } from '../policy/role-rows';

/** Роль в разделе «Роли»: ещё версия для правки и сколько у неё держателей. */
export interface RoleRecord extends RoleDefinition {
  readonly version: number;
  /** Включая отключённых пользователей. */
  readonly holders: number;
}

const RECORD_SELECT = {
  ...ROLE_SELECT,
  version: true,
  _count: { select: { holders: true } },
} as const;

/** Роли CRM из базы. Работает внутри текущей транзакции, если она есть. */
@Injectable()
export class RoleDirectory {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /** Роли с версией и числом держателей, в порядке ролей. */
  async records(): Promise<RoleRecord[]> {
    const rows = await this.txHost.tx.role.findMany({
      select: RECORD_SELECT,
      orderBy: ROLE_ORDER,
    });
    return rows.map(toRecord);
  }

  async record(id: string): Promise<RoleRecord> {
    const row = await this.txHost.tx.role.findUnique({
      where: { id },
      select: RECORD_SELECT,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toRecord(row);
  }

  async byId(id: string): Promise<RoleDefinition> {
    const row = await this.txHost.tx.role.findUnique({
      where: { id },
      select: ROLE_SELECT,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return toRoleDefinition(row);
  }

  /** Роль по коду: для команд на сервере, они принимают --role CEO. */
  async byCode(code: string): Promise<RoleDefinition> {
    const row = await this.txHost.tx.role.findUnique({
      where: { code },
      select: ROLE_SELECT,
    });
    if (!row) throw new DomainError('ROLE_NOT_FOUND', { role: code });
    return toRoleDefinition(row);
  }

  /** Роли по id, в порядке id запроса. Неизвестная роль — ROLE_NOT_FOUND. */
  async byIds(ids: readonly string[]): Promise<RoleDefinition[]> {
    const rows = await this.txHost.tx.role.findMany({
      where: { id: { in: [...ids] } },
      select: ROLE_SELECT,
    });
    return ids.map((id) => {
      const row = rows.find((role) => role.id === id);
      if (!row) throw new DomainError('ROLE_NOT_FOUND', { roleId: id });
      return toRoleDefinition(row);
    });
  }
}

function toRecord({
  version,
  _count,
  ...role
}: Prisma.RoleGetPayload<{ select: typeof RECORD_SELECT }>): RoleRecord {
  return { ...toRoleDefinition(role), version, holders: _count.holders };
}
