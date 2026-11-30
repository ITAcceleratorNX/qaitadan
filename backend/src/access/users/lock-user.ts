import type { Prisma } from '@prisma/client';

/**
 * Изменения одной учётной записи идут по очереди. Вход, смена пароля и ролей и отключение
 * берут эту блокировку и после неё заново проверяют данные: иначе вход, начатый до сброса
 * пароля, мог бы открыть сессию уже после него.
 */
export async function lockUser(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.$queryRaw`
    SELECT 1 FROM "users" WHERE "id" = ${userId}::uuid FOR NO KEY UPDATE`;
}
