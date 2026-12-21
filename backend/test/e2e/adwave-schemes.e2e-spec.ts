import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { dataOf, type ApiClient } from '../support/http';
import { salesActor } from '../support/sales';
const path = '/finance/adwave-schemes';
const draft = {
  name: 'Условия копирайтера',
  roleCode: 'COPYWRITER',
  validFrom: '2026-11-01',
  reason: 'Согласование',
  components: [],
  tiers: [],
};
interface View {
  id: string;
  version: number;
  status: string;
  validTo: string | null;
}
describe('Версии схем AdWave', () => {
  let t: TestApp;
  let api: ApiClient;
  beforeAll(async () => {
    t = await createTestApp();
    api = (await salesActor(t, [Role.CEO])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  it('публикует две версии на границе месяца, отклоняет повторы и сохраняет историю', async () => {
    const first = dataOf<View>(await api.post(path, draft).expect(201));
    const publish = (row: View) =>
      api.post(path + '/' + row.id + '/publish', {
        version: row.version,
        reason: 'Согласовано',
      });
    await publish(first).expect(200);
    await publish(first).expect(409);
    const next = dataOf<View>(
      await api
        .post(path, { ...draft, sourceId: first.id, validFrom: '2026-12-01' })
        .expect(201),
    );
    await publish(next).expect(200);
    for (const [date, id] of [
      ['2026-11-30', first.id],
      ['2026-12-01', next.id],
    ] as const) {
      const page = dataOf<{ items: View[] }>(
        await api.get(path + '?status=PUBLISHED&date=' + date).expect(200),
      );
      expect(page.items.map((r) => r.id)).toEqual([id]);
    }
    const clash = dataOf<View>(
      await api.post(path, { ...draft, validFrom: '2026-12-01' }).expect(201),
    );
    await publish(clash).expect(409);
    expect(await t.prisma.accrual.count()).toBe(0);
    const lead = (await salesActor(t, [Role.TEAM_LEAD], [t.directions.ADWAVE]))
      .api;
    await lead.get(path).expect(403);
    await lead
      .post(path + '/' + next.id + '/archive', {
        version: 2,
        reason: 'Проверка',
      })
      .expect(403);
  });
});
