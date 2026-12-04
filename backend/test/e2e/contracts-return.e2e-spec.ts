import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { draftContract } from '../support/contracts';
import { salesActor } from '../support/sales';

/** Ошибка последнего шага не оставляет закрытых договоров или записей аудита. */
describe('Возврат сделки: откат документов', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  it('недопустимый этап откатывает закрытие нескольких договоров, их версии и аудит', async () => {
    const ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    const owner = await salesActor(t);
    const first = await draftContract(t, ops, { ownerId: owner.user.id });
    await ops.post('/contracts', { dealId: first.deal.id }).expect(201);
    const beforeDeal = await t.prisma.deal.update({
      where: { id: first.deal.id },
      data: { stage: 'FINAL_PROPOSAL' },
    });
    const where = { dealId: first.deal.id };
    const beforeContracts = await t.prisma.contract.findMany({
      where,
      orderBy: { id: 'asc' },
    });
    const beforeAudit = await t.prisma.auditLog.count();
    const beforeHistory = await t.prisma.dealStageHistory.count({ where });
    await owner.api
      .post(`/deals/${first.deal.id}/return`, {
        version: beforeDeal.version,
        comment: 'Уже на финальном КП',
      })
      .expect(422);
    expect(
      await t.prisma.contract.findMany({ where, orderBy: { id: 'asc' } }),
    ).toEqual(beforeContracts);
    expect(
      await t.prisma.deal.findUniqueOrThrow({ where: { id: first.deal.id } }),
    ).toEqual(beforeDeal);
    expect(await t.prisma.auditLog.count()).toBe(beforeAudit);
    expect(await t.prisma.dealStageHistory.count({ where })).toBe(
      beforeHistory,
    );
  });
});
