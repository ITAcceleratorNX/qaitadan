import { DomainError } from '../errors/domain-error';

/** Нужная часть делегата Prisma для таблицы с колонкой version. */
interface VersionedTable {
  updateMany(args: {
    where: { id: string; version?: number };
    data: { version: { increment: number } };
  }): PromiseLike<{ count: number }>;
  count(args: { where: { id: string } }): PromiseLike<number>;
}

/**
 * Защита от одновременной правки (§11.7). Вызывается первой в транзакции: увеличивает version
 * и до её конца блокирует строку, поэтому всё, что прочитано дальше, уже не изменится.
 *
 * version — с какой версией работал пользователь: если запись с тех пор изменили, будет
 * 409. Без неё (архив, служебные действия) строка только блокируется.
 */
export async function claimVersion(
  table: VersionedTable,
  id: string,
  version?: number,
): Promise<void> {
  const { count } = await table.updateMany({
    where: { id, version },
    data: { version: { increment: 1 } },
  });
  if (count > 0) return;

  const exists = (await table.count({ where: { id } })) > 0;
  throw new DomainError(exists ? 'CONCURRENT_MODIFICATION' : 'NOT_FOUND');
}
