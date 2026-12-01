import { DomainError } from '../errors/domain-error';
import type { ErrorCode } from '../errors/error-catalog';

type Ids = readonly (string | null | undefined)[];

/** Нужная часть делегата Prisma для таблицы с архивом. */
interface ArchivableTable {
  count(args: {
    where: { id: { in: string[] }; isActive: true };
  }): PromiseLike<number>;
}

/**
 * Выбрать можно только действующую запись. Ссылка, которая уже сохранена (before), остаётся
 * и после архива: иначе старую карточку нельзя было бы изменить. Пустые значения не проверяются.
 */
export async function assertSelectable(
  table: ArchivableTable,
  error: ErrorCode,
  after: Ids,
  before: Ids = [],
): Promise<void> {
  const added = [...new Set(after)].filter(
    (id): id is string => !!id && !before.includes(id),
  );
  if (added.length === 0) return;

  const available = await table.count({
    where: { id: { in: added }, isActive: true },
  });
  if (available < added.length) throw new DomainError(error);
}
