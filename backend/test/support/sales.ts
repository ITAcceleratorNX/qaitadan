import { Role } from '@prisma/client';
import type { TestApp } from './app';
import {
  TEST_PASSWORD,
  createClient,
  createDeal,
  createUser,
} from './factories';
import { clientFor, postLogin, sessionOf } from './http';

export async function salesActor(
  t: TestApp,
  roles: Role[] = [Role.SALES_HEAD],
  directionIds?: string[],
) {
  const user = await createUser(t.prisma, { roles, directionIds });
  const response = await postLogin(t.server, user.email, TEST_PASSWORD).expect(
    200,
  );
  const session = sessionOf(response, user);
  return { user, session, api: clientFor(t.server, session) };
}
export async function salesDeal(
  t: TestApp,
  responsibleUserId: string,
  directionId: string | null = null,
) {
  const client = await createClient(t.prisma, {
    createdById: responsibleUserId,
  });
  const deal = await createDeal(t.prisma, {
    clientId: client.id,
    responsibleUserId,
    directionId,
  });
  return { client, deal };
}
export const MANUAL_PROPOSAL = {
  kind: 'FINAL',
  currency: 'KZT',
  items: [
    {
      source: 'MANUAL',
      name: 'Ведение рекламы',
      billingType: 'MONTHLY',
      quantity: '1',
      unitPrice: '150000.55',
    },
  ],
};
