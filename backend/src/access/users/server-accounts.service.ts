import { Injectable, NotFoundException } from '@nestjs/common';
import type { Role } from '@prisma/client';
import { PrismaService } from '../../platform/database/prisma.service';
import { assertServerCanManageAccount } from '../policy/account-management';
import {
  AccountChanges,
  type AccountEditor,
  type UserWithPassword,
} from './account-changes.service';
import { normalizeEmail } from './normalize-email';
import type { UserView } from './user.view';

interface ServerAccount {
  readonly email: string;
  readonly fullName: string;
  readonly role: Role;
}

/**
 * Учётные записи администратора, CEO и опер. директора (§6.1 плана, №27). Через API ими
 * управлять нельзя, поэтому сервис вызывают только команды из src/cli. reason — кто
 * согласовал и почему: пишется в журнал вместо автора.
 */
@Injectable()
export class ServerAccounts {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountChanges,
  ) {}

  create(
    reason: string,
    { role, ...account }: ServerAccount,
  ): Promise<UserWithPassword> {
    return this.accounts.create(editorFor(reason), {
      ...account,
      roles: [role],
    });
  }

  async grantRole(
    reason: string,
    email: string,
    role: Role,
  ): Promise<UserWithPassword> {
    const id = await this.findId(email);
    return this.accounts.grantRole(editorFor(reason), id, role);
  }

  async revokeRole(
    reason: string,
    email: string,
    role: Role,
  ): Promise<UserWithPassword> {
    const id = await this.findId(email);
    return this.accounts.revokeRole(editorFor(reason), id, role);
  }

  async resetPassword(
    reason: string,
    email: string,
  ): Promise<UserWithPassword> {
    const id = await this.findId(email);
    return this.accounts.resetPassword(editorFor(reason), id);
  }

  async setActive(
    reason: string,
    email: string,
    isActive: boolean,
  ): Promise<UserView> {
    const id = await this.findId(email);
    return this.accounts.setActive(editorFor(reason), id, isActive);
  }

  private async findId(email: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(email) },
      select: { id: true },
    });
    if (!user) throw new NotFoundException(`User ${email} not found`);
    return user.id;
  }
}

function editorFor(reason: string): AccountEditor {
  return { userId: null, reason, authorize: assertServerCanManageAccount };
}
