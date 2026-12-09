import type { Prisma } from '@prisma/client';
import type { DealLabels, DealRecord } from '../application/sales.types';

/** Название клиента и имя ответственного для списка сделок: два запроса на страницу. */
export async function dealLabels(
  db: Prisma.TransactionClient,
  deals: readonly DealRecord[],
): Promise<Map<string, DealLabels>> {
  const [clients, users] = await Promise.all([
    db.client.findMany({
      where: { id: { in: [...new Set(deals.map((d) => d.clientId))] } },
      select: { id: true, name: true },
    }),
    db.user.findMany({
      where: {
        id: { in: [...new Set(deals.map((d) => d.responsibleUserId))] },
      },
      select: { id: true, fullName: true },
    }),
  ]);
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const userName = new Map(users.map((u) => [u.id, u.fullName]));
  return new Map(
    deals.map((deal) => [
      deal.id,
      {
        clientName: clientName.get(deal.clientId) ?? '',
        responsibleName: userName.get(deal.responsibleUserId) ?? '',
      },
    ]),
  );
}
