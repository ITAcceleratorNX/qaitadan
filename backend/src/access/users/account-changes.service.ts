import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, type Role, SessionRevokeReason } from '@prisma/client';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { Clock } from '../../platform/time/clock';
import { accountLevel, isLevelRaised } from '../policy/account-level';
import {
  type RoleAssignment,
  assertDirectionsFit,
  roleCodes,
} from '../policy/role-assignment';
import { SessionService } from '../sessions/session.service';
import { lockUser } from './lock-user';
import { normalizeEmail } from './normalize-email';
import { RoleAssignmentStore } from './role-assignment.store';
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
  readonly roles: readonly RoleAssignment[];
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
    private readonly roles: RoleAssignmentStore,
    private readonly clock: Clock,
  ) {}

  async create(
    editor: AccountEditor,
    account: NewAccount,
  ): Promise<UserWithPassword> {
    editor.authorize([], roleCodes(account.roles));
    assertDirectionsFit(account.roles);
    const email = normalizeEmail(account.email);
    const existing = await this.txHost.tx.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    // bcrypt медленный, поэтому хеш считается до транзакции
    const temporary = await this.issuePassword();
    const user = await this.txHost.withTransaction(async () => {
      await this.roles.assertDirectionsAvailable([], account.roles);
      const { id } = await this.txHost.tx.user.create({
        data: {
          email,
          fullName: account.fullName,
          isActive: account.isActive ?? true,
          ...temporary.data,
        },
        select: { id: true },
      });
      await this.roles.replaceAll(id, account.roles, editor.userId);
      const created = await this.getView(id);
      await this.recordChange(editor, null, created);
      return created;
    });
    return { user, oneTimePassword: temporary.password };
  }

  replaceRoles(
    editor: AccountEditor,
    id: string,
    roles: readonly RoleAssignment[],
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, roles, () => roles);
  }

  /** Если роль уже есть, заменяет её направления. */
  grantRole(
    editor: AccountEditor,
    id: string,
    granted: RoleAssignment,
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, [granted], (current) => [
      ...current.filter(({ role }) => role !== granted.role),
      granted,
    ]);
  }

  revokeRole(
    editor: AccountEditor,
    id: string,
    role: Role,
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, [], (current) =>
      current.filter((held) => held.role !== role),
    );
  }

  async resetPassword(
    editor: AccountEditor,
    id: string,
  ): Promise<UserWithPassword> {
    const temporary = await this.issuePassword();
    return this.txHost.withTransaction(async () => {
      const roles = roleCodes((await this.lock(id)).roles);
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
      const roles = roleCodes(before.roles);
      editor.authorize(roles, roles);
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
    granted: readonly RoleAssignment[],
    next: (current: readonly RoleAssignment[]) => readonly RoleAssignment[],
  ): Promise<UserWithPassword> {
    // Повысится ли уровень, станет известно под блокировкой, а хеш нужен до неё
    const temporary =
      accountLevel(roleCodes(granted)) === 'STANDARD'
        ? null
        : await this.issuePassword();

    return this.txHost.withTransaction(async () => {
      const before = await this.lock(id);
      const after = next(before.roles);
      const codes = [roleCodes(before.roles), roleCodes(after)] as const;
      editor.authorize(...codes);
      assertDirectionsFit(granted);
      await this.roles.assertDirectionsAvailable(before.roles, after);
      await this.roles.replaceAll(id, after, editor.userId);

      const issued = isLevelRaised(...codes) ? temporary : null;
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
    await this.audit.record({
      action: AuditAction.PASSWORD_RESET,
      entityType: 'User',
      entityId: userId,
      reason: editor.reason,
    });
  }

  /** Пишет в журнал разницу с текущим состоянием; без изменений записи нет. */
  private async recordUpdate(
    editor: AccountEditor,
    before: UserView,
  ): Promise<UserView> {
    const after = await this.getView(before.id);
    await this.recordChange(editor, before, after);
    return after;
  }

  private recordChange(
    { reason }: AccountEditor,
    before: UserView | null,
    after: UserView,
  ): Promise<void> {
    return this.audit.recordChange({
      entityType: 'User',
      entityId: after.id,
      before,
      after,
      reason,
    });
  }

  private issuePassword(): Promise<TemporaryPassword> {
    return issueTemporaryPassword(this.clock.now());
  }
}
