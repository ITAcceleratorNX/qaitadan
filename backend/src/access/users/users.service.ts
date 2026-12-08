import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../platform/database/prisma.service';
import { DomainError } from '../../platform/errors/domain-error';
import type { AccessContext } from '../policy/access-context';
import { accountLevel } from '../policy/account-level';
import { assertCanManageAccount } from '../policy/account-management';
import type { HeldRole } from '../policy/role-assignment';
import { RoleDirectory } from '../roles/role-directory';
import { ROLE_SELECT, toRoleDefinition } from '../policy/role-rows';
import {
  AccountChanges,
  type AccountEditor,
  type UserWithPassword,
} from './account-changes.service';
import type { CreateUserDto } from './dto/create-user.dto';
import type { RoleAssignmentDto } from './dto/user-roles.dto';
import {
  type UserView,
  WITH_ROLES,
  roleDefinitionsOf,
  roleRefsOf,
  toUserView,
} from './user.view';

/** Раздел «Пользователи». Кто какой учётной записью управляет — account-management.ts. */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountChanges,
    private readonly roles: RoleDirectory,
  ) {}

  /** roleId — только те, у кого есть роль: кого затронет её изменение. */
  async findAll(roleId?: string) {
    const users = await this.prisma.user.findMany({
      where: roleId === undefined ? {} : { roles: { some: { roleId } } },
      orderBy: { createdAt: 'desc' },
      include: WITH_ROLES,
    });
    return users.map((user) => ({
      ...toUserView(user),
      level: accountLevel(roleDefinitionsOf(user)),
    }));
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
        roles: roleRefsOf(user),
      })),
    };
  }

  async findById(id: string) {
    return this.withLevel(await this.accounts.getView(id));
  }

  async create(access: AccessContext, dto: CreateUserDto) {
    return this.withPassword(
      await this.accounts.create(editorOf(access), {
        email: dto.email,
        fullName: dto.fullName,
        isActive: dto.isActive,
        roles: await this.toHeldRoles(dto.roles),
      }),
    );
  }

  /**
   * Заменяет набор ролей вместе с направлениями. Свои роли менять нельзя никому, даже CEO.
   */
  async setRoles(
    access: AccessContext,
    id: string,
    roles: readonly RoleAssignmentDto[],
  ) {
    if (access.userId === id) {
      throw new DomainError('OWN_ROLES_CHANGE_FORBIDDEN');
    }
    return this.withPassword(
      await this.accounts.replaceRoles(
        editorOf(access),
        id,
        await this.toHeldRoles(roles),
      ),
    );
  }

  /** Свой пароль меняют с проверкой текущего: POST /auth/change-password. */
  async resetPassword(access: AccessContext, id: string) {
    assertNotSelf(access, id);
    return this.withPassword(
      await this.accounts.resetPassword(editorOf(access), id),
    );
  }

  async setActive(access: AccessContext, id: string, isActive: boolean) {
    assertNotSelf(access, id);
    return this.withLevel(
      await this.accounts.setActive(editorOf(access), id, isActive),
    );
  }

  async revokeForEmployeeArchive(
    access: AccessContext,
    id: string,
  ): Promise<void> {
    assertNotSelf(access, id);
    await this.accounts.revokeForEmployeeArchive(editorOf(access), id);
  }

  /** Роли по id из запроса. Направления без роли с выбором направлений отклонит AccountChanges. */
  private async toHeldRoles(
    roles: readonly RoleAssignmentDto[],
  ): Promise<HeldRole[]> {
    const definitions = await this.roles.byIds(
      roles.map(({ roleId }) => roleId),
    );
    // id в запросе не повторяются (UserRolesDto)
    return definitions.map((role) => ({
      role,
      directionIds:
        roles.find(({ roleId }) => roleId === role.id)?.directionIds ?? [],
    }));
  }

  /** По уровню фронтенд решает, какие действия показать. В журнал уровень не попадает. */
  private async withLevel(user: UserView) {
    const held = await this.prisma.userRole.findMany({
      where: { userId: user.id },
      select: { role: { select: ROLE_SELECT } },
    });
    const roles = held.map(({ role }) => toRoleDefinition(role));
    return { ...user, level: accountLevel(roles) };
  }

  private async withPassword({ user, oneTimePassword }: UserWithPassword) {
    return { user: await this.withLevel(user), oneTimePassword };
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
