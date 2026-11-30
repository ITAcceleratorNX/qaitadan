import { Injectable } from '@nestjs/common';
import type { Role } from '@prisma/client';
import { PrismaService } from '../../platform/database/prisma.service';
import { DomainError } from '../../platform/errors/domain-error';
import type { AccessContext } from '../policy/access-context';
import { accountLevel } from '../policy/account-level';
import { assertCanManageAccount } from '../policy/account-management';
import {
  AccountChanges,
  type AccountEditor,
  type UserWithPassword,
} from './account-changes.service';
import type { CreateUserDto } from './dto/create-user.dto';
import { type UserView, WITH_ROLES, rolesOf, toUserView } from './user.view';

/** Раздел «Пользователи». Кто какой учётной записью управляет — account-management.ts. */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountChanges,
  ) {}

  async findAll() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
      include: WITH_ROLES,
    });
    return users.map((user) => withLevel(toUserView(user)));
  }

  async listAssignees() {
    const users = await this.prisma.user.findMany({
      where: { isActive: true },
      orderBy: { fullName: 'asc' },
      include: WITH_ROLES,
    });
    return {
      items: users.map((user) => ({
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        roles: rolesOf(user),
      })),
    };
  }

  async findById(id: string) {
    return withLevel(await this.accounts.getView(id));
  }

  async create(access: AccessContext, dto: CreateUserDto) {
    return withPassword(await this.accounts.create(editorOf(access), dto));
  }

  /** Заменяет набор ролей. Свои роли менять нельзя никому, даже CEO. */
  async setRoles(access: AccessContext, id: string, roles: readonly Role[]) {
    if (access.userId === id) {
      throw new DomainError('OWN_ROLES_CHANGE_FORBIDDEN');
    }
    return withPassword(
      await this.accounts.replaceRoles(editorOf(access), id, roles),
    );
  }

  /** Свой пароль меняют с проверкой текущего: POST /auth/change-password. */
  async resetPassword(access: AccessContext, id: string) {
    assertNotSelf(access, id);
    return withPassword(
      await this.accounts.resetPassword(editorOf(access), id),
    );
  }

  async setActive(access: AccessContext, id: string, isActive: boolean) {
    assertNotSelf(access, id);
    return withLevel(
      await this.accounts.setActive(editorOf(access), id, isActive),
    );
  }
}

function editorOf(access: AccessContext): AccountEditor {
  return {
    userId: access.userId,
    authorize: (before, after) => {
      assertCanManageAccount(access, before, after);
    },
  };
}

function assertNotSelf(access: AccessContext, id: string): void {
  if (access.userId === id) {
    throw new DomainError('OWN_ACCOUNT_CHANGE_FORBIDDEN');
  }
}

/** По уровню фронтенд решает, какие действия показать. В журнал уровень не попадает. */
function withLevel(user: UserView) {
  return { ...user, level: accountLevel(user.roles) };
}

function withPassword({ user, oneTimePassword }: UserWithPassword) {
  return { user: withLevel(user), oneTimePassword };
}
