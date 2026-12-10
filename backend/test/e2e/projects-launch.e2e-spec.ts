import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { LaunchProjectUseCase } from '../../src/modules/projects/application/launch-project.use-case';
import {
  type VersionView,
  approveVersion,
  draftContract,
  launchOf,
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

  /** Согласованный договор с полными данными: подписание требует обе даты (Developer 2). */
  async function approvedContract() {
    const fixture = await draftContract(t, ops, {
      directionId: t.directions.QAITADAN,
    });
    const version = dataOf<VersionView>(
      await ops
        .put(`/contract-versions/${fixture.version.id}`, {
          version: fixture.version.version,
          currency: 'KZT',
          startsOn: '2026-12-01',
          endsOn: '2027-01-31',
          items: [
            {
              source: 'MANUAL',
              name: 'Объём',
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

  /*
   * После слияния с Documents (10.12.2026) подписание требует даты договора, а объём без
   * единицы работ запрещает база, поэтому проблемы готовности при подписании не возникают:
   * проверка `assessLaunchReadiness` остаётся страховкой (unit-тесты launch-readiness).
   * Запуск может не пройти из-за сбоя — этот путь и проверяется.
   */
  it('сбой запуска не отменяет подпись: проект ждёт запуска, ручной повтор создаёт один проект', async () => {
    const fixture = await approvedContract();
    const failure = jest
      .spyOn(t.app.get(LaunchProjectUseCase), 'execute')
      .mockRejectedValueOnce(new Error('Temporary integration failure'));
    const signed = await signApproved(accountant, fixture.contract.id);
    failure.mockRestore();
    expect(signed.status).toBe('SIGNED');
    expect(await launchOf(ops, fixture.contract.id)).toMatchObject({
      state: 'FAILED',
      attempts: 1,
      projectId: null,
      errorCode: 'PROJECT_LAUNCH_FAILED',
      canRetry: true,
    });
    expect(
      await t.prisma.project.count({ where: { dealId: fixture.deal.id } }),
    ).toBe(0);
    expect(
      await t.prisma.deal.findUniqueOrThrow({ where: { id: fixture.deal.id } }),
    ).toMatchObject({ status: 'WON' });

    // Строка в «Ожидают запуска»: данных хватает, проблем нет
    expect((await queue()).find((r) => r.dealId === fixture.deal.id)).toEqual(
      expect.objectContaining({
        contractId: fixture.contract.id,
        signedOn: '2026-12-01',
        problems: [],
      }),
    );

    // Два одновременных ручных запуска: один проект
    const results = await Promise.all([
      ops.post(`/deals/${fixture.deal.id}/project`, {}),
      ops.post(`/deals/${fixture.deal.id}/project`, {}),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = results.find((r) => r.status === 201);
    if (!winner) throw new Error('No project');
    expect(errorOf(results.find((r) => r.status === 409) ?? winner).code).toBe(
      'PROJECT_ALREADY_EXISTS_FOR_DEAL',
    );
    const created = dataOf<{
      id: string;
      status: string;
      latestPeriod: { startsOn: string; endsOn: string };
    }>(winner);
    expect(created).toMatchObject({
      status: 'TEAM_FORMING',
      latestPeriod: { startsOn: '2026-12-01', endsOn: '2027-01-31' },
    });
    expect((await queue()).some((r) => r.dealId === fixture.deal.id)).toBe(
      false,
    );
    // Ручной запуск закрывает задание подписания тем же проектом
    expect(await launchOf(ops, fixture.contract.id)).toMatchObject({
      state: 'SUCCEEDED',
      projectId: created.id,
    });
  });

  it('список «Ожидают запуска» доступен только с правом запуска', async () => {
    await accountant.get('/project-launches').expect(403);
    const sales = await salesActor(t, [Role.SALES]);
    await sales.api.get('/project-launches').expect(403);
    // Подписание бухгалтером не даёт ему права запускать проекты вручную
    const fixture = await approvedContract();
    await signApproved(accountant, fixture.contract.id);
    await accountant.post(`/deals/${fixture.deal.id}/project`, {}).expect(403);
  });
});
