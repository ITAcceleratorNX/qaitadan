import { seedDraftFiles } from '../support/document-files';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { fixedCalculation } from '../support/calculations';
import {
  approveVersion,
  signApproved,
  type ContractView,
  type VersionView,
} from '../support/contracts';
import { dataOf, errorOf } from '../support/http';
import { Role } from '../support/roles';
import { salesActor, salesDeal } from '../support/sales';

describe('Договор из расчётного КП', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-09T12:00:00Z')),
    });
  });
  afterAll(async () => {
    await t.close();
  });

  it('сохраняет общую цену при правке дат, блокирует подмену состава и даёт бухгалтеру подписать без доступа к экономике', async () => {
    const sales = await salesActor(t);
    const ops = await salesActor(t, [Role.OPERATIONS_DIRECTOR]);
    const accountant = await salesActor(t, [Role.ACCOUNTANT]);
    const { deal } = await salesDeal(t, sales.user.id, t.directions.QAITADAN);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'PROJECT_CALCULATION' },
    });
    const calculation = await fixedCalculation(t, sales.api, deal.id);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'FINAL_PROPOSAL' },
    });
    const proposal = dataOf<{ id: string }>(
      await sales.api
        .post(`/deals/${deal.id}/proposals/from-calculation`, {
          calculationId: calculation.id,
          kind: 'FINAL',
        })
        .expect(201),
    );
    await sales.api
      .post(`/proposals/${proposal.id}/send`, { version: 1 })
      .expect(200);
    await sales.api
      .post(`/proposals/${proposal.id}/confirm`, {
        version: 2,
        confirmedOn: '2026-12-09',
        comment: 'Согласовано клиентом',
      })
      .expect(200);
    const currentDeal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    await sales.api
      .post(`/deals/${deal.id}/stage`, {
        version: currentDeal.version,
        stage: 'CONTRACT_APPROVAL',
      })
      .expect(200);
    const created = dataOf<{
      contract: ContractView;
      initialVersion: VersionView;
    }>(await ops.api.post('/contracts', { dealId: deal.id }).expect(201));
    expect(created.initialVersion.amount).toBe('1000000.00');
    expect(created.initialVersion.items[0]?.totalPrice).toBe('0.00');
    const sourceItems = await t.prisma.proposalItem.findMany({
      where: { proposalId: proposal.id },
      orderBy: { lineNo: 'asc' },
    });
    const fields = {
      version: created.initialVersion.version,
      currency: 'KZT',
      startsOn: '2026-12-10',
      endsOn: '2027-01-09',
      items: sourceItems.map(
        ({
          source,
          serviceId,
          packageId,
          name,
          billingType,
          workUnitId,
          volume,
          quantity,
          unitPrice,
        }) => ({
          source,
          serviceId,
          packageId,
          name,
          billingType,
          workUnitId,
          volume: volume?.toString() ?? null,
          quantity: quantity.toString(),
          unitPrice: unitPrice.toFixed(2),
        }),
      ),
    };
    expect(
      errorOf(
        await ops.api
          .put(`/contract-versions/${created.initialVersion.id}`, {
            ...fields,
            items: fields.items.map((item) => ({
              ...item,
              name: 'Другой состав',
            })),
          })
          .expect(422),
      ).code,
    ).toBe('CONTRACT_COMMERCIAL_MISMATCH');
    const edited = dataOf<VersionView>(
      await ops.api
        .put(`/contract-versions/${created.initialVersion.id}`, fields)
        .expect(200),
    );
    expect(edited.amount).toBe('1000000.00');
    expect(edited.startsOn).toBe('2026-12-10');
    await seedDraftFiles(t, created.contract.id, edited.id, deal.id);
    await approveVersion(ops.api, edited);
    await accountant.api.get(`/calculations/${calculation.id}`).expect(403);
    const signed = await signApproved(accountant.api, created.contract.id);
    expect(signed.status).toBe('SIGNED');
    expect(
      (await t.prisma.deal.findUniqueOrThrow({ where: { id: deal.id } }))
        .status,
    ).toBe('WON');
  });
});
