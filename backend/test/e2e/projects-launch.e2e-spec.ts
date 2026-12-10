import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type VersionView,
  approveVersion,
  draftContract,
  signApproved,
} from '../support/contracts';

interface QueueItem {
  dealId: string;
  contractId: string;
  signedOn: string | null;
  problems: { code: string; itemId?: string }[];
}

/** Запуск проекта по подписанию основного договора (ТЗ проектов §3, ADR-27 D1). */
describe('Проекты: запуск по подписанию договора и «Ожидают запуска»', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  /** Договор без срока: ни длительности, ни даты окончания — запуск должен остановиться. */
  async function contractWithoutPeriod() {
    const fixture = await draftContract(t, ops, {
      directionId: t.directions.QAITADAN,
    });
    const version = dataOf<VersionView>(
      await ops
        .put(`/contract-versions/${fixture.version.id}`, {
          version: fixture.version.version,
          currency: 'KZT',
          items: [
            {
              source: 'MANUAL',
              name: 'Объём без срока',
              billingType: 'MONTHLY',
              workUnitId: (await t.prisma.workUnit.findFirstOrThrow()).id,
              volume: '8',
              quantity: '1',
              unitPrice: '100',
            },
          ],
        })
        .expect(200),
    );
    await approveVersion(ops, version);
    return fixture;
  }
  const queue = async (api = ops) =>
    dataOf<{ items: QueueItem[] }>(
      await api.get('/project-launches?limit=100').expect(200),
    ).items;

  it('неполные данные не отменяют подпись: проект ждёт запуска со списком проблем, повтор после исправления', async () => {
    const fixture = await contractWithoutPeriod();
    const signed = await signApproved(accountant, fixture.contract.id);
    expect(signed.status).toBe('SIGNED');
    expect(signed.projectLaunch?.status).toBe('BLOCKED');
    expect(signed.projectLaunch?.problems).toEqual([
      { code: 'PROJECT_PERIOD_REQUIRED' },
    ]);
    expect(
      await t.prisma.project.count({ where: { dealId: fixture.deal.id } }),
    ).toBe(0);
    expect(
      await t.prisma.deal.findUniqueOrThrow({ where: { id: fixture.deal.id } }),
    ).toMatchObject({ status: 'WON' });

    // Строка в «Ожидают запуска» с теми же проблемами
    expect((await queue()).find((r) => r.dealId === fixture.deal.id)).toEqual(
      expect.objectContaining({
        contractId: fixture.contract.id,
        signedOn: '2026-12-01',
        problems: [{ code: 'PROJECT_PERIOD_REQUIRED' }],
      }),
    );
    const blocked = errorOf(
      await ops.post(`/deals/${fixture.deal.id}/project`, {}).expect(422),
    );
    expect(blocked).toMatchObject({
      code: 'PROJECT_LAUNCH_BLOCKED',
      details: {
        problems: [{ code: 'PROJECT_PERIOD_REQUIRED' }],
      },
    });

    // Версия договора заблокирована: срок указывает опер. директор при повторе запуска
    const results = await Promise.all([
      ops.post(`/deals/${fixture.deal.id}/project`, { endsOn: '2027-01-31' }),
      ops.post(`/deals/${fixture.deal.id}/project`, { endsOn: '2027-01-31' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = results.find((r) => r.status === 201);
    if (!winner) throw new Error('No project');
    const created = dataOf<{
      status: string;
      latestPeriod: { startsOn: string; endsOn: string };
    }>(winner);
    // Начало периода — дата подписания, в договоре своей даты нет (В1)
    expect(created).toMatchObject({
      status: 'TEAM_FORMING',
      latestPeriod: { startsOn: '2026-12-01', endsOn: '2027-01-31' },
    });
    expect((await queue()).some((r) => r.dealId === fixture.deal.id)).toBe(
      false,
    );
  });

  it('список «Ожидают запуска» доступен только с правом запуска', async () => {
    await accountant.get('/project-launches').expect(403);
    const sales = await salesActor(t, [Role.SALES]);
    await sales.api.get('/project-launches').expect(403);
    // Подписание бухгалтером не даёт ему права запускать проекты вручную
    const fixture = await contractWithoutPeriod();
    await signApproved(accountant, fixture.contract.id);
    await accountant.post(`/deals/${fixture.deal.id}/project`, {}).expect(403);
  });
});
