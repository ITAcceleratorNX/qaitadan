import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, SessionRevokeReason } from '@prisma/client';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { DomainError } from '../../platform/errors/domain-error';
import { Clock } from '../../platform/time/clock';
import { accountLevel, isLevelRaised } from '../policy/account-level';
import { type HeldRole, assertDirectionsFit } from '../policy/role-assignment';
import type { RoleDefinition } from '../policy/role-definition';
import { heldRolesOf } from '../policy/role-rows';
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
  readonly authorize: (
    before: readonly RoleDefinition[],
    after: readonly RoleDefinition[],
  ) => void;
}

export interface NewAccount {
  readonly email: string;
  readonly fullName: string;
  readonly roles: readonly HeldRole[];
  readonly isActive?: boolean;
}

/** oneTimePassword показывается один раз тому, кто выполнил действие; null — пароль прежний. */
export interface UserWithPassword {
  readonly user: UserView;
  readonly oneTimePassword: string | null;
}

/** Учётная запись под блокировкой: то, что увидит журнал, и роли с их правами. */
interface LockedAccount {
  readonly view: UserView;
  readonly held: readonly HeldRole[];
  /** Выдаваемые роли, перечитанные под блокировкой. */
  readonly granted: readonly HeldRole[];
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
    editor.authorize([], definitionsOf(account.roles));
    assertDirectionsFit(account.roles);
    const email = normalizeEmail(account.email);
    const existing = await this.txHost.tx.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictException('User with this email already exists');
    }

    // bcrypt медленный, поэтому хеш считается до транзакции
    const temporary = await this.issuePassword();
    const user = await this.txHost.withTransaction(async () => {
      // Роль могли изменить после проверки выше: под блокировкой — её нынешние права
      const roles = await this.roles.lockRoles(null, account.roles);
      editor.authorize([], definitionsOf(roles));
      assertDirectionsFit(roles);
      await this.roles.assertDirectionsAvailable([], roles);
      const { id } = await this.txHost.tx.user.create({
        data: {
          email,
          fullName: account.fullName,
          isActive: account.isActive ?? true,
          ...temporary.data,
        },
        select: { id: true },
      });
      await this.roles.replaceAll(id, roles, editor.userId);
      const created = await this.getView(id);
      await this.recordChange(editor, null, created);
      return created;
    });
    return { user, oneTimePassword: temporary.password };
  }

  replaceRoles(
    editor: AccountEditor,
    id: string,
    roles: readonly HeldRole[],
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, roles, (_, granted) => granted);
  }

  /** Если роль уже есть, заменяет её направления. */
  grantRole(
    editor: AccountEditor,
    id: string,
    granted: HeldRole,
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, [granted], (current, fresh) => [
      ...current.filter(({ role }) => role.id !== granted.role.id),
      ...fresh,
    ]);
  }

  revokeRole(
    editor: AccountEditor,
    id: string,
    roleId: string,
  ): Promise<UserWithPassword> {
    return this.changeRoles(editor, id, [], (current) =>
      current.filter(({ role }) => role.id !== roleId),
    );
  }

  async resetPassword(
    editor: AccountEditor,
    id: string,
  ): Promise<UserWithPassword> {
    const temporary = await this.issuePassword();
    return this.txHost.withTransaction(async () => {
      const roles = definitionsOf((await this.lock(id)).held);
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
    return this.changeActivity(editor, id, isActive);
  }

  async revokeForEmployeeArchive(
    editor: AccountEditor,
    id: string,
  ): Promise<void> {
    await this.changeActivity(editor, id, false, true);
  }

  private changeActivity(
    editor: AccountEditor,
    id: string,
    isActive: boolean,
    allowAlreadyInactive = false,
  ): Promise<UserView> {
    return this.txHost.withTransaction(async () => {
      const { view: before, held } = await this.lock(id);
      // Архив карточки уже отключённого сотрудника не меняет его учётную запись.
      if (allowAlreadyInactive && !before.isActive) return before;
      const roles = definitionsOf(held);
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
    return toUserView(await this.load(id));
  }

  private async load(id: string) {
    const user = await this.txHost.tx.user.findUnique({
      where: { id },
      include: WITH_ROLES,
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Если уровень учётной записи повышается, её пароль и сессии сбрасываются (SEC-15):
   * пароль мог знать тот, кто управлял ею раньше. granted — роли, которые могут добавиться;
   * next получает их перечитанными под блокировкой (§5.5 плана ролей).
   */
  private async changeRoles(
    editor: AccountEditor,
    id: string,
    granted: readonly HeldRole[],
    next: (
      current: readonly HeldRole[],
      granted: readonly HeldRole[],
    ) => readonly HeldRole[],
  ): Promise<UserWithPassword> {
    // Повысится ли уровень, станет известно под блокировкой, а хеш нужен до неё
    const temporary =
      accountLevel(definitionsOf(granted)) === 'STANDARD'
        ? null
        : await this.issuePassword();

    return this.txHost.withTransaction(async () => {
      const {
        view: before,
        held,
        granted: fresh,
      } = await this.lock(id, granted);
      const after = next(held, fresh);
      const roles = [definitionsOf(held), definitionsOf(after)] as const;
      editor.authorize(...roles);
      assertDirectionsFit(fresh);
      await this.roles.assertDirectionsAvailable(held, after);
      await this.roles.replaceAll(id, after, editor.userId);

      const raised = isLevelRaised(...roles);
      // Уровень роли повысили, пока хеш считался: без нового пароля сохранять нельзя
      if (raised && !temporary) {
        throw new DomainError('CONCURRENT_MODIFICATION');
      }
      const issued = raised ? temporary : null;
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

  /** Сначала пользователь, затем его и выдаваемые роли; права ролей читаются после этого. */
  private async lock(
    id: string,
    granted: readonly HeldRole[] = [],
  ): Promise<LockedAccount> {
    await lockUser(this.txHost.tx, id);
    const fresh = await this.roles.lockRoles(id, granted);
    const user = await this.load(id);
    return { view: toUserView(user), held: heldRolesOf(user), granted: fresh };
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

function definitionsOf(held: readonly HeldRole[]): RoleDefinition[] {
  return held.map(({ role }) => role);
}
