import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../platform/database/prisma.service';
import { assertServerCanManageAccount } from '../policy/account-management';
import { RoleDirectory } from '../roles/role-directory';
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
  /** Код роли. */
  readonly role: string;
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
    private readonly roles: RoleDirectory,
  ) {}

  async create(
    reason: string,
    { role, ...account }: ServerAccount,
  ): Promise<UserWithPassword> {
    return this.accounts.create(editorFor(reason), {
      ...account,
      // Системные роли действуют во всех направлениях
      roles: [{ role: await this.roles.byCode(role), directionIds: [] }],
    });
  }

  /** directionCodes — коды направлений; если роль уже есть, они заменяют прежние. */
  async grantRole(
    reason: string,
    email: string,
    role: string,
    directionCodes: readonly string[] = [],
  ): Promise<UserWithPassword> {
    const id = await this.findId(email);
    const directionIds = await this.findDirections(directionCodes);
    return this.accounts.grantRole(editorFor(reason), id, {
      role: await this.roles.byCode(role),
      directionIds,
    });
  }

  async revokeRole(
    reason: string,
    email: string,
    role: string,
  ): Promise<UserWithPassword> {
    const id = await this.findId(email);
    const { id: roleId } = await this.roles.byCode(role);
    return this.accounts.revokeRole(editorFor(reason), id, roleId);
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

  /** Роли для вывода команды: «CEO, TEAM_LEAD (ADWAVE)». */
  async describeRoles(roles: UserView['roles']): Promise<string> {
    const directions = await this.prisma.direction.findMany({
      orderBy: { sortOrder: 'asc' },
      select: { id: true, code: true },
    });
    return roles
      .map(({ role, directionIds }) => {
        const codes = directions
          .filter(({ id }) => directionIds?.includes(id))
          .map(({ code }) => code);
        return codes.length > 0 ? `${role} (${codes.join(', ')})` : role;
      })
      .join(', ');
  }

  private async findDirections(codes: readonly string[]): Promise<string[]> {
    const found = await this.prisma.direction.findMany({
      where: { code: { in: [...codes] } },
      select: { id: true, code: true },
    });
    const unknown = codes.filter(
      (code) => !found.some((direction) => direction.code === code),
    );
    if (unknown.length > 0) {
      throw new NotFoundException(
        `Directions not found: ${unknown.join(', ')}`,
      );
    }
    return found.map(({ id }) => id);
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
