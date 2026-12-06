import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AuditCursor,
  type AuditFilter,
  AuditReader,
} from '../../platform/audit/audit-reader';

type AuditPage = Awaited<ReturnType<AuditReader['find']>>;

const USER = 'User';
const ROLE = 'Role';

/** Чтение журнала. Вместо id пользователей — их имена: так понятно, кто что сделал. */
@Injectable()
export class AuditLogService {
  constructor(
    private readonly reader: AuditReader,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /**
   * Журнал доступов (№29): события учётных записей — вход, пароль, роли с
   * направлениями, отключение, связь с карточкой сотрудника — и изменения самих ролей
   * (§2 плана ролей). Отбор по сущности, а не по полям: финансовых значений в этих
   * событиях не бывает. С userId — только события этой учётной записи.
   */
  async findAccessEvents(userId: string | undefined, cursor: AuditCursor) {
    const { items, meta } = await this.reader.find(
      userId === undefined
        ? { entityType: [USER, ROLE] }
        : { entityType: USER, entityId: userId },
      cursor,
    );
    const subjects = (type: string) =>
      items.filter((event) => event.entityType === type);
    const person = await this.loadNames(
      items
        .map(({ actorUserId }) => actorUserId)
        .concat(subjects(USER).map(({ entityId }) => entityId)),
    );
    const role = await this.loadRoles(
      subjects(ROLE).map(({ entityId }) => entityId),
    );
    return {
      items: items.map((event) => ({
        ...toEvent(event, person),
        user: event.entityType === USER ? person(event.entityId) : null,
        role: event.entityType === ROLE ? role(event.entityId) : null,
      })),
      meta,
    };
  }

  /** История одной записи со всеми значениями, в том числе финансовыми. */
  async findHistory(filter: AuditFilter, cursor: AuditCursor) {
    const { items, meta } = await this.reader.find(filter, cursor);
    const person = await this.loadNames(
      items.map(({ actorUserId }) => actorUserId),
    );
    return { items: items.map((event) => toEvent(event, person)), meta };
  }

  /** Название роли — нынешнее: прежние видны в изменениях события. */
  private async loadRoles(ids: readonly string[]) {
    const roles = await this.txHost.tx.role.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, name: true },
    });
    const byId = new Map(roles.map((role) => [role.id, role]));
    return (id: string) => byId.get(id) ?? { id, name: null };
  }

  private async loadNames(ids: readonly (string | null)[]) {
    const users = await this.txHost.tx.user.findMany({
      where: { id: { in: ids.filter((id) => id !== null) } },
      select: { id: true, fullName: true },
    });
    const byId = new Map(users.map((user) => [user.id, user]));
    return (id: string | null) =>
      id === null ? null : (byId.get(id) ?? { id, fullName: null });
  }
}

type Person = (
  id: string | null,
) => { id: string; fullName: string | null } | null;

/** actor null — действие системы или команды на сервере. */
function toEvent<T extends Pick<AuditPage['items'][number], 'actorUserId'>>(
  { actorUserId, ...event }: T,
  person: Person,
) {
  return { ...event, actor: person(actorUserId) };
}
