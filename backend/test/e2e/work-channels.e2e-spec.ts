import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createDeal } from '../support/factories';
import { workFixture } from '../support/work';
interface Channel {
  id: string;
  version: number;
  url: string | null;
  externalId: string | null;
}
describe('Ссылки на чаты: карточка родителя и версия', () => {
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
  it('создаёт версию 1, обновляет с CAS и не раскрывает ссылку финансовому набору или снятому участнику', async () => {
    const f = await workFixture(t, ops, accountant);
    const path = `/projects/${f.project.id}/communication-channels/TELEGRAM`;
    const channel = dataOf<Channel>(
      await ops
        .put(path, {
          version: 0,
          url: 'https://t.me/example',
          externalId: '-12345',
        })
        .expect(200),
    );
    expect(channel.version).toBe(1);
    await f.worker.api
      .get(`/projects/${f.project.id}/communication-channels`)
      .expect(200);
    await accountant
      .get(`/projects/${f.project.id}/communication-channels`)
      .expect(403);
    await f.owner.api
      .put(path, { version: channel.version, url: 'https://t.me/other' })
      .expect(403);
    const after = dataOf<Channel>(
      await ops
        .put(path, { version: 1, url: 'https://t.me/updated' })
        .expect(200),
    );
    expect(after.version).toBe(2);
    expect(after.externalId).toBeNull();
    await ops.put(path, { version: 1, url: 'https://t.me/old' }).expect(409);
    expect(
      await t.prisma.communicationChannel.count({
        where: { projectId: f.project.id },
      }),
    ).toBe(1);
    await ops
      .post(`/project-assignments/${f.assignment.id}/end`, {
        version: f.assignment.version,
        endsOn: '2026-12-02',
      })
      .expect(200);
    await f.worker.api
      .get(`/projects/${f.project.id}/communication-channels`)
      .expect(404);
  });
  it('отклоняет пустые, небезопасные ссылки, null версии и неизвестного провайдера', async () => {
    const f = await workFixture(t, ops, accountant);
    const path = `/projects/${f.project.id}/communication-channels/TELEGRAM`;
    await ops.put(path, { version: 0 }).expect(422);
    await ops.put(path, { version: 0, url: 'javascript:alert(1)' }).expect(400);
    await ops
      .put(path, { version: null, url: 'https://t.me/example' })
      .expect(400);
    await ops
      .put(path.replace('TELEGRAM', 'UNKNOWN'), {
        version: 0,
        url: 'https://t.me/example',
      })
      .expect(400);
    expect(
      await t.prisma.communicationChannel.count({
        where: { projectId: f.project.id },
      }),
    ).toBe(0);
  });
  it('РОП меняет ссылку своей сделки только до передачи на согласование', async () => {
    const rop = await salesActor(t, [Role.SALES_HEAD]);
    const deal = await createDeal(t.prisma, {
      responsibleUserId: rop.user.id,
      directionId: t.directions.QAITADAN,
    });
    const path = `/deals/${deal.id}/communication-channels/WHATSAPP`;
    const channel = dataOf<Channel>(
      await rop.api
        .put(path, { version: 0, url: 'https://wa.me/77000000000' })
        .expect(200),
    );
    const foreign = await salesActor(t, [Role.SALES_HEAD]);
    await foreign.api
      .get(`/deals/${deal.id}/communication-channels`)
      .expect(404);
    await t.prisma.deal.update({
      where: { id: deal.id },
      data: { stage: 'CONTRACT_APPROVAL' },
    });
    await rop.api
      .put(path, { version: channel.version, url: 'https://wa.me/77111111111' })
      .expect(422);
  });
});
