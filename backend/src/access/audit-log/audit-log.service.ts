import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AuditCursor,
  type AuditFilter,
  AuditReader,
} from '../../platform/audit/audit-reader';

type AuditPage = Awaited<ReturnType<AuditReader['find']>>;

/** Чтение журнала. Вместо id пользователей — их имена: так понятно, кто что сделал. */
@Injectable()
export class AuditLogService {
  constructor(
    private readonly reader: AuditReader,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /**
   * Журнал доступов (№29): только события учётных записей — вход, пароль, роли с
   * направлениями, отключение, связь с карточкой сотрудника. Отбор по сущности, а не по
   * полям: финансовых значений в событиях пользователя не бывает.
   */
  async findAccessEvents(userId: string | undefined, cursor: AuditCursor) {
    const { items, meta } = await this.reader.find(
      { entityType: 'User', entityId: userId },
      cursor,
    );
    const person = await this.loadNames(
      items.flatMap(({ actorUserId, entityId }) => [actorUserId, entityId]),
    );
    return {
      items: items.map((event) => ({
        ...toEvent(event, person),
        user: person(event.entityId),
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
