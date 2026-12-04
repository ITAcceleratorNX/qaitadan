import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import {
  type ContractView,
  type VersionView,
  approveVersion,
  draftContract,
  readyContractDeal,
  signApproved,
} from '../support/contracts';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';

describe('Договоры: номера, конкурентные решения и атомарный возврат', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  // В UTC ещё 31 декабря, в бизнес-часовом поясе уже 2027 год.
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-31T20:30:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  it('параллельное создание разных договоров выдаёт уникальные номера по направлению и бизнес-году', async () => {
    const deals = await Promise.all(
      Array.from({ length: 6 }, () => readyContractDeal(t)),
    );
    const results = await Promise.all(
      deals.map(({ deal }) => ops.post('/contracts', { dealId: deal.id })),
    );
    expect(results.map((r) => r.status)).toEqual(Array(6).fill(201));
    const numbers = results.map(
      (r) => dataOf<{ contract: ContractView }>(r).contract.number,
    );
    expect(new Set(numbers).size).toBe(6);
    const direction = await t.prisma.direction.findUniqueOrThrow({
      where: { id: t.directions.ADWAVE },
    });
    expect(
      numbers.every((number) =>
        number.startsWith(`${direction.contractNumberPrefix}-2027-`),
      ),
    ).toBe(true);
    const other = await draftContract(t, ops, {
      directionId: t.directions.QAITADAN,
    });
    const prefix = await t.prisma.direction.findUniqueOrThrow({
      where: { id: t.directions.QAITADAN },
    });
    expect(other.contract.number).toBe(
      `${prefix.contractNumberPrefix}-2027-0001`,
    );
  });
  it('ручной номер, занявший следующий авто-номер, не блокирует создание', async () => {
    const current = await draftContract(t, ops);
    const counter = await t.prisma.documentCounter.findUniqueOrThrow({
      where: {
        directionId_kind_year: {
          directionId: current.directionId,
          kind: 'CONTRACT',
          year: 2027,
        },
      },
    });
    const prefix = await t.prisma.direction.findUniqueOrThrow({
      where: { id: current.directionId },
    });
    const reserved = `${prefix.contractNumberPrefix}-2027-${(counter.lastValue + 1).toString().padStart(4, '0')}`;
    await accountant
      .put(`/contracts/${current.contract.id}/number`, {
        version: current.contract.version,
        number: reserved,
      })
      .expect(200);
    const next = await draftContract(t, ops);
    expect(next.contract.number).toBe(
      `${prefix.contractNumberPrefix}-2027-${(counter.lastValue + 2).toString().padStart(4, '0')}`,
    );
    const conflict = await draftContract(t, ops);
    await accountant
      .put(`/contracts/${conflict.contract.id}/number`, {
        version: conflict.contract.version,
        number: reserved,
      })
      .expect(409);
    expect(
      (
        await t.prisma.contract.findUniqueOrThrow({
          where: { id: conflict.contract.id },
        })
      ).version,
    ).toBe(conflict.contract.version);
  });
  it('два приложения к одному подписанному договору получают /1 и /2; ручная бронь /3 пропускается', async () => {
    const { contract, version, deal } = await draftContract(t, ops);
    await approveVersion(ops, version);
    const parent = await signApproved(accountant, contract.id);
    const results = await Promise.all(
      [1, 2].map(() =>
        ops.post('/contracts', {
          dealId: deal.id,
          kind: 'APPENDIX',
          parentContractId: parent.id,
        }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([201, 201]);
    const appendices = results.map(
      (r) => dataOf<{ contract: ContractView }>(r).contract,
    );
    expect(appendices.map((a) => a.number).sort()).toEqual([
      `${parent.number}/1`,
      `${parent.number}/2`,
    ]);
    const first = appendices[0];
    if (!first) throw new Error('No appendix');
    await accountant
      .put(`/contracts/${first.id}/number`, {
        version: first.version,
        number: `${parent.number}/3`,
      })
      .expect(200);
    const third = dataOf<{
      contract: ContractView;
      initialVersion: VersionView;
    }>(
      await ops
        .post('/contracts', {
          dealId: deal.id,
          kind: 'APPENDIX',
          parentContractId: parent.id,
        })
        .expect(201),
    );
    expect(third.contract.number).toBe(`${parent.number}/4`);
    expect(third.contract.appendixNo).toBe(4);
    const beforeHistory = await t.prisma.dealStageHistory.count({
      where: { dealId: deal.id },
    });
    await approveVersion(ops, third.initialVersion);
    await signApproved(accountant, third.contract.id);
    expect(
      await t.prisma.dealStageHistory.count({ where: { dealId: deal.id } }),
    ).toBe(beforeHistory);
    expect(
      (await t.prisma.contract.findUniqueOrThrow({ where: { id: parent.id } }))
        .status,
    ).toBe('SIGNED');
  });
  it('две правки одной версии и два решения по версии не теряют изменений', async () => {
    const { contract, version } = await draftContract(t, ops);
    const changes = await Promise.all(
      ['Один', 'Два'].map((title) =>
        ops.patch(`/contracts/${contract.id}`, { version: 1, title }),
      ),
    );
    expect(changes.map((r) => r.status).sort()).toEqual([200, 409]);
    const sent = dataOf<VersionView>(
      await ops
        .post(`/contract-versions/${version.id}/submit`, { version: 1 })
        .expect(200),
    );
    const decisions = await Promise.all(
      ['APPROVED', 'REJECTED'].map((decision) =>
        ops.post(`/contract-versions/${version.id}/approvals`, {
          version: sent.version,
          decision,
          comment: 'Решение',
        }),
      ),
    );
    expect(decisions.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(
      await t.prisma.contractApproval.count({
        where: { contractVersionId: version.id },
      }),
    ).toBe(1);
  });
  it('возврат РОП закрывает все неподписанные договоры в одной транзакции; чужая сделка недоступна', async () => {
    const owner = await salesActor(t);
    const { contract, version, deal } = await draftContract(t, ops, {
      ownerId: owner.user.id,
    });
    await approveVersion(ops, version);
    const before = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    const next = dataOf<{ stage: string; version: number }>(
      await owner.api
        .post(`/deals/${deal.id}/return`, {
          version: before.version,
          comment: 'Согласовать другой бюджет',
        })
        .expect(200),
    );
    expect(next.stage).toBe('FINAL_PROPOSAL');
    expect(
      (
        await t.prisma.contract.findUniqueOrThrow({
          where: { id: contract.id },
        })
      ).status,
    ).toBe('TERMINATED');
    expect(
      (
        await t.prisma.contractVersion.findUniqueOrThrow({
          where: { id: version.id },
        })
      ).status,
    ).toBe('APPROVED');
    await accountant
      .post(`/contracts/${contract.id}/sign`, {
        version: 4,
        signedOn: '2026-12-01',
        signedDocumentUrl: 'https://files.test/scan.pdf',
      })
      .expect(422);
    const history = await t.prisma.dealStageHistory.findMany({
      where: { dealId: deal.id },
    });
    expect(history.at(-1)).toMatchObject({
      fromStage: 'CONTRACT_APPROVAL',
      toStage: 'FINAL_PROPOSAL',
      comment: 'Согласовать другой бюджет',
    });
    const stranger = await salesActor(t);
    await stranger.api
      .post(`/deals/${deal.id}/return`, {
        version: next.version,
        comment: 'Чужой возврат',
      })
      .expect(404);
  });
  it('гонка подписания и возврата имеет ровно один согласованный итог без частичного сохранения', async () => {
    const owner = await salesActor(t);
    const { contract, version, deal } = await draftContract(t, ops, {
      ownerId: owner.user.id,
    });
    await approveVersion(ops, version);
    const head = await t.prisma.contract.findUniqueOrThrow({
      where: { id: contract.id },
    });
    const currentDeal = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    const results = await Promise.all([
      accountant.post(`/contracts/${contract.id}/sign`, {
        version: head.version,
        signedOn: '2026-12-01',
        signedDocumentUrl: 'https://files.test/signed.pdf',
      }),
      owner.api.post(`/deals/${deal.id}/return`, {
        version: currentDeal.version,
        comment: 'Пересмотр договора',
      }),
    ]);
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.every((r) => [200, 409, 422].includes(r.status))).toBe(true);
    const after = await t.prisma.contract.findUniqueOrThrow({
      where: { id: contract.id },
    });
    const sold = await t.prisma.deal.findUniqueOrThrow({
      where: { id: deal.id },
    });
    expect([
      ['SIGNED', 'WON', 'CONTRACT_SIGNED'],
      ['TERMINATED', 'OPEN', 'FINAL_PROPOSAL'],
    ]).toContainEqual([after.status, sold.status, sold.stage]);
    expect(
      await t.prisma.dealStageHistory.count({ where: { dealId: deal.id } }),
    ).toBe(1);
  });
});
