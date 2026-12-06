import type { Prisma, PrismaClient } from '@prisma/client';

async function isWaitingForLock(db: PrismaClient): Promise<boolean> {
  const [row] = await db.$queryRaw<{ waiting: boolean }[]>`
    SELECT count(*) > 0 AS waiting FROM pg_stat_activity
    WHERE datname = current_database() AND wait_event_type = 'Lock'`;
  return row?.waiting ?? false;
}

/**
 * Воспроизводит гонку каждый раз, а не случайно: транзакция делает hold (берёт блокировку
 * и, может быть, уже что-то меняет), запускает request, ждёт, пока тот остановится на
 * блокировке, выполняет change и только потом фиксирует изменения и отпускает его.
 */
export async function raceAfter<T>(
  db: PrismaClient,
  hold: (tx: Prisma.TransactionClient) => Promise<unknown>,
  request: () => PromiseLike<T>,
  change: (tx: Prisma.TransactionClient) => Promise<unknown> = async () => {},
): Promise<T> {
  const pending = await db.$transaction(async (tx) => {
    await hold(tx);
    // В массиве: транзакция не должна ждать сам запрос, он ждёт её
    const started = [Promise.resolve(request())];
    while (!(await isWaitingForLock(db))) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await change(tx);
    return started;
  });
  const [result] = await Promise.all(pending);
  if (result === undefined) throw new Error('The request returned nothing');
  return result;
}

/** Гонка с изменением пользователя: request ждёт блокировку его строки. */
export function raceOnUserLock<T>(
  db: PrismaClient,
  userId: string,
  request: () => PromiseLike<T>,
  change: (tx: Prisma.TransactionClient) => Promise<unknown>,
): Promise<T> {
  return raceAfter(
    db,
    (tx) => tx.$queryRaw`
      SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE`,
    request,
    change,
  );
}
