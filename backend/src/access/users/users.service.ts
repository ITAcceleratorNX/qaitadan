import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, type Role, SessionRevokeReason } from '@prisma/client';
import { diffChanges } from '../../platform/audit/audit-diff';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { DomainError } from '../../platform/errors/domain-error';
import { Clock } from '../../platform/time/clock';
import type { AccessContext } from '../policy/access-context';
import { canChangeRoles, isPrivilegedRole } from '../policy/privileged-roles';
import { SessionService } from '../sessions/session.service';
import { CreateUserDto } from './dto/create-user.dto';
import { lockUser } from './lock-user';
import { normalizeEmail } from './normalize-email';
import {
  type TemporaryPassword,
  issueTemporaryPassword,
} from './temporary-password';
import { USER_ROLES_SELECT, rolesOf, toUserView } from './user.view';

const WITH_ROLES = { roles: USER_ROLES_SELECT } as const;

type UserView = ReturnType<typeof toUserView>;

/** oneTimePassword показывается один раз тому, кто выполнил действие; null — пароль прежний. */
export interface UserWithPassword {
  readonly user: UserView;
  readonly oneTimePassword: string | null;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly sessions: SessionService,
    private readonly clock: Clock,
  ) {}

  async create(
    access: AccessContext,
    dto: CreateUserDto,
  ): Promise<UserWithPassword> {
    this.assertCanChangeRoles(access, [], dto.roles);
    const email = normalizeEmail(dto.email);
    const existing = await this.txHost.tx.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    // bcrypt медленный, поэтому хеш считается до транзакции
    const temporary = await this.issuePassword();
    const user = await this.txHost.withTransaction(async () => {
      const created = toUserView(
        await this.txHost.tx.user.create({
          data: {
            email,
            fullName: dto.fullName,
            isActive: dto.isActive ?? true,
            ...temporary.data,
            roles: {
              create: dto.roles.map((role) => ({
                role,
                grantedById: access.userId,
              })),
            },
          },
          include: WITH_ROLES,
        }),
      );
      await this.audit.record({
        action: AuditAction.CREATE,
        entityType: 'User',
        entityId: created.id,
        changes: diffChanges(null, created),
      });
      return created;
    });
    return { user, oneTimePassword: temporary.password };
  }

  async findAll() {
    const users = await this.txHost.tx.user.findMany({
      orderBy: { createdAt: 'desc' },
      include: WITH_ROLES,
    });
    return users.map(toUserView);
  }

  async listAssignees() {
    const users = await this.txHost.tx.user.findMany({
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

  findById(id: string): Promise<UserView> {
    return this.getView(id);
  }

  /**
   * Заменяет набор ролей. Свои роли менять нельзя никому, даже CEO.
   *
   * Если учётная запись впервые получает роль с доступом к деньгам, её пароль и сессии
   * сбрасываются (SEC-15): прежний пароль мог знать администратор, который её создал.
   */
  async setRoles(
    access: AccessContext,
    id: string,
    roles: readonly Role[],
  ): Promise<UserWithPassword> {
    if (access.userId === id) {
      throw new DomainError('OWN_ROLES_CHANGE_FORBIDDEN');
    }
    // Какие роли есть сейчас, станет известно под блокировкой, а хеш нужен до неё
    const temporary = roles.some(isPrivilegedRole)
      ? await this.issuePassword()
      : null;

    return this.txHost.withTransaction(async () => {
      const before = await this.lockForChange(access, id, roles);
      await this.replaceRoles(access, id, roles);
      const isFirstPrivileged = !before.roles.some(isPrivilegedRole);
      const issued = isFirstPrivileged ? temporary : null;
      if (issued) {
        await this.replacePassword(
          id,
          issued,
          SessionRevokeReason.PRIVILEGED_ROLE_GRANTED,
        );
      }
      const user = await this.recordUpdate(before);
      return { user, oneTimePassword: issued?.password ?? null };
    });
  }

  /** Свой пароль меняют с проверкой текущего: POST /auth/change-password. */
  async resetPassword(
    access: AccessContext,
    id: string,
  ): Promise<UserWithPassword> {
    this.assertNotSelf(access, id);
    const temporary = await this.issuePassword();
    return this.txHost.withTransaction(async () => {
      await this.lockForChange(access, id);
      await this.replacePassword(
        id,
        temporary,
        SessionRevokeReason.PASSWORD_RESET,
      );
      const user = await this.getView(id);
      return { user, oneTimePassword: temporary.password };
    });
  }

  /** Отключённый пользователь теряет доступ сразу, все его сессии завершаются. */
  async setActive(
    access: AccessContext,
    id: string,
    isActive: boolean,
  ): Promise<UserView> {
    this.assertNotSelf(access, id);
    return this.txHost.withTransaction(async () => {
      const before = await this.lockForChange(access, id);
      if (before.isActive === isActive) return before;

      await this.txHost.tx.user.update({ where: { id }, data: { isActive } });
      if (!isActive) {
        await this.sessions.revokeAll(id, SessionRevokeReason.USER_DEACTIVATED);
      }
      return this.recordUpdate(before);
    });
  }

  /**
   * Блокирует учётную запись и только потом проверяет права: между проверкой и изменением
   * роли не успеют измениться. Администратор не может ни выдать роль с доступом к деньгам,
   * ни изменить пароль, статус или роли учётной записи, у которой она есть (SEC-15).
   */
  private async lockForChange(
    access: AccessContext,
    id: string,
    nextRoles?: readonly Role[],
  ): Promise<UserView> {
    await lockUser(this.txHost.tx, id);
    const before = await this.getView(id);
    this.assertCanChangeRoles(access, before.roles, nextRoles ?? before.roles);
    return before;
  }

  private assertCanChangeRoles(
    access: AccessContext,
    before: readonly Role[],
    after: readonly Role[],
  ): void {
    if (!canChangeRoles(access, before, after)) {
      throw new DomainError('PRIVILEGED_ROLES_FORBIDDEN');
    }
  }

  private assertNotSelf(access: AccessContext, id: string): void {
    if (access.userId === id) {
      throw new DomainError('OWN_ACCOUNT_CHANGE_FORBIDDEN');
    }
  }

  private async replaceRoles(
    access: AccessContext,
    userId: string,
    roles: readonly Role[],
  ): Promise<void> {
    const { tx } = this.txHost;
    await tx.userRole.deleteMany({
      where: { userId, role: { notIn: [...roles] } },
    });
    // skipDuplicates сохраняет, кто и когда выдал уже имеющиеся роли
    await tx.userRole.createMany({
      data: roles.map((role) => ({
        userId,
        role,
        grantedById: access.userId,
      })),
      skipDuplicates: true,
    });
  }

  /** Новый одноразовый пароль; все сессии завершаются в той же транзакции. */
  private async replacePassword(
    userId: string,
    temporary: TemporaryPassword,
    reason: SessionRevokeReason,
  ): Promise<void> {
    await this.txHost.tx.user.update({
      where: { id: userId },
      data: temporary.data,
    });
    await this.sessions.revokeAll(userId, reason);
    await this.audit.record({
      action: AuditAction.PASSWORD_RESET,
      entityType: 'User',
      entityId: userId,
    });
  }

  /** Пишет в журнал разницу с текущим состоянием; без изменений записи нет. */
  private async recordUpdate(before: UserView): Promise<UserView> {
    const after = await this.getView(before.id);
    const changes = diffChanges(before, after);
    if (Object.keys(changes).length > 0) {
      await this.audit.record({
        action: AuditAction.UPDATE,
        entityType: 'User',
        entityId: before.id,
        changes,
      });
    }
    return after;
  }

  private issuePassword(): Promise<TemporaryPassword> {
    return issueTemporaryPassword(this.clock.now());
  }

  /** Вне транзакции txHost.tx — обычный клиент Prisma. */
  private async getView(id: string): Promise<UserView> {
    const user = await this.txHost.tx.user.findUnique({
      where: { id },
      include: WITH_ROLES,
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserView(user);
  }
}
