import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, type Role, SessionRevokeReason } from '@prisma/client';
import {
  type AuditChanges,
  diffChanges,
} from '../../platform/audit/audit-diff';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { Clock } from '../../platform/time/clock';
import { accountLevel, isLevelRaised } from '../policy/account-level';
import { SessionService } from '../sessions/session.service';
import { lockUser } from './lock-user';
import { normalizeEmail } from './normalize-email';
import {
  type TemporaryPassword,
  issueTemporaryPassword,
} from './temporary-password';
import { type UserView, WITH_ROLES, toUserView } from './user.view';

/** Кто меняет учётную запись и вправе ли он это делать. */
export interface AccountEditor {
  /** Пользователь, который выдаёт роли; null — команда на сервере. */
  readonly userId: string | null;
  /** Основание для журнала. */
  readonly reason?: string;
  /**
   * Бросает ошибку, если роли before нельзя заменить на after. Для существующей учётной
   * записи вызывается под блокировкой: между проверкой и изменением роли не изменятся.
   */
  readonly authorize: (before: readonly Role[], after: readonly Role[]) => void;
}

export interface NewAccount {
  readonly email: string;
  readonly fullName: string;
  readonly roles: readonly Role[];
  readonly isActive?: boolean;
}

/** oneTimePassword показывается один раз тому, кто выполнил действие; null — пароль прежний. */
export interface UserWithPassword {
  readonly user: UserView;
  readonly oneTimePassword: string | null;
}

/**
 * Изменения учётных записей: блокировка, сама операция, отзыв сессий и журнал в одной
 * транзакции. Права проверяет AccountEditor: у API и команды на сервере они разные.
 */
@Injectable()
export class AccountChanges {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
    private readonly sessions: SessionService,
    private readonly clock: Clock,
  ) {}

  async create(
    editor: AccountEditor,
    account: NewAccount,
  ): Promise<UserWithPassword> {
    editor.authorize([], account.roles);
    const email = normalizeEmail(account.email);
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
            fullName: account.fullName,
            isActive: account.isActive ?? true,
            ...temporary.data,
            roles: {
              create: account.roles.map((role) => ({
                role,
                grantedById: editor.userId,
              })),
            },
          },
          include: WITH_ROLES,
        }),
      );
      await this.record(
        editor,
        AuditAction.CREATE,
        created.id,
        diffChanges(null, created),
      );
      return created;
    });
    return { user, oneTimePassword: temporary.password };
  }

  replaceRoles(
    editor: AccountEditor,
    id: string,
    roles: readonly Role[],
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, roles, () => roles);
  }

  grantRole(
    editor: AccountEditor,
    id: string,
    role: Role,
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, [role], (current) => [
      ...new Set([...current, role]),
    ]);
  }

  revokeRole(
    editor: AccountEditor,
    id: string,
    role: Role,
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, [], (current) =>
      current.filter((held) => held !== role),
    );
  }

  async resetPassword(
    editor: AccountEditor,
    id: string,
  ): Promise<UserWithPassword> {
    const temporary = await this.issuePassword();
    return this.txHost.withTransaction(async () => {
      const { roles } = await this.lock(id);
      editor.authorize(roles, roles);
      await this.replacePassword(
        editor,
        id,
        temporary,
        SessionRevokeReason.PASSWORD_RESET,
      );
      return {
        user: await this.getView(id),
        oneTimePassword: temporary.password,
      };
    });
  }

  /** Отключённый пользователь теряет доступ сразу, все его сессии завершаются. */
  setActive(
    editor: AccountEditor,
    id: string,
    isActive: boolean,
  ): Promise<UserView> {
    return this.txHost.withTransaction(async () => {
      const before = await this.lock(id);
      editor.authorize(before.roles, before.roles);
      if (before.isActive === isActive) return before;

      await this.txHost.tx.user.update({ where: { id }, data: { isActive } });
      if (!isActive) {
        await this.sessions.revokeAll(id, SessionRevokeReason.USER_DEACTIVATED);
      }
      return this.recordUpdate(editor, before);
    });
  }

  /** Вне транзакции txHost.tx — обычный клиент Prisma. */
  async getView(id: string): Promise<UserView> {
    const user = await this.txHost.tx.user.findUnique({
      where: { id },
      include: WITH_ROLES,
    });
    if (!user) throw new NotFoundException('User not found');
    return toUserView(user);
  }

  /**
   * Если уровень учётной записи повышается, её пароль и сессии сбрасываются (SEC-15):
   * пароль мог знать тот, кто управлял ею раньше. granted — роли, которые могут добавиться.
   */
  private async changeRoles(
    editor: AccountEditor,
    id: string,
    granted: readonly Role[],
    next: (current: readonly Role[]) => readonly Role[],
  ): Promise<UserWithPassword> {
    // Повысится ли уровень, станет известно под блокировкой, а хеш нужен до неё
    const temporary =
      accountLevel(granted) === 'STANDARD' ? null : await this.issuePassword();

    return this.txHost.withTransaction(async () => {
      const before = await this.lock(id);
      const roles = next(before.roles);
      editor.authorize(before.roles, roles);
      await this.saveRoles(editor, id, roles);

      const issued = isLevelRaised(before.roles, roles) ? temporary : null;
      if (issued) {
        await this.replacePassword(
          editor,
          id,
          issued,
          SessionRevokeReason.PRIVILEGED_ROLE_GRANTED,
        );
      }
      const user = await this.recordUpdate(editor, before);
      return { user, oneTimePassword: issued?.password ?? null };
    });
  }

  private async lock(id: string): Promise<UserView> {
    await lockUser(this.txHost.tx, id);
    return this.getView(id);
  }

  private async saveRoles(
    editor: AccountEditor,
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
        grantedById: editor.userId,
      })),
      skipDuplicates: true,
    });
  }

  /** Новый одноразовый пароль; все сессии завершаются в той же транзакции. */
  private async replacePassword(
    editor: AccountEditor,
    userId: string,
    temporary: TemporaryPassword,
    revokeReason: SessionRevokeReason,
  ): Promise<void> {
    await this.txHost.tx.user.update({
      where: { id: userId },
      data: temporary.data,
    });
    await this.sessions.revokeAll(userId, revokeReason);
    await this.record(editor, AuditAction.PASSWORD_RESET, userId);
  }

  /** Пишет в журнал разницу с текущим состоянием; без изменений записи нет. */
  private async recordUpdate(
    editor: AccountEditor,
    before: UserView,
  ): Promise<UserView> {
    const after = await this.getView(before.id);
    const changes = diffChanges(before, after);
    if (Object.keys(changes).length > 0) {
      await this.record(editor, AuditAction.UPDATE, before.id, changes);
    }
    return after;
  }

  private record(
    { reason }: AccountEditor,
    action: AuditAction,
    entityId: string,
    changes?: AuditChanges,
  ): Promise<void> {
    return this.audit.record({
      action,
      entityType: 'User',
      entityId,
      changes,
      reason,
    });
  }

  private issuePassword(): Promise<TemporaryPassword> {
    return issueTemporaryPassword(this.clock.now());
  }
}
