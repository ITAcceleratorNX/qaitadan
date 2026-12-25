import { randomUUID } from 'node:crypto';
import { INITIAL_PAYROLL_RULES } from '../../src/modules/finance/domain/payroll-rules';
import { type TestApp, createTestApp } from '../support/app';
import { ensureAccrualPeriod } from '../support/finance';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { raceAfter } from '../support/locks';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

const PATH = '/finance/payroll-rules';

interface Version {
  id: string;
  versionNo: number;
  version: number;
  effectiveMonth: string;
  status: string;
  reason: string;
  rules: object;
  createdByName: string;
  publishedByName: string | null;
}
interface Effective {
  rules: object;
  version: Version | null;
  draft: Version | null;
  earliestMonth: string | null;
}

/** ADR-35 п. 1: правила направления — версии с начала месяца, история не переписывается. */
describe('Правила зарплаты Production', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let actorId: string;
  let directionId: string;
  let directionNo = 0;

  beforeAll(async () => {
    t = await createTestApp();
    const actor = await salesActor(t, [Role.CEO]);
    ceo = actor.api;
    actorId = actor.user.id;
  });
  afterAll(async () => {
    await t.close();
  });
  /** Своё направление у каждого теста: опубликованные версии удалить нельзя. */
  beforeEach(async () => {
    const source = await t.prisma.direction.findUniqueOrThrow({
      where: { id: t.directions.QAITADAN },
    });
    // Префикс номера договора — только буквы
    const suffix = `PR${String.fromCharCode(65 + directionNo++)}`;
    const direction = await t.prisma.direction.create({
      data: {
        ...source,
        id: undefined,
        code: `PAYROLL_${suffix}`,
        name: `Правила ${suffix}`,
        contractNumberPrefix: suffix,
      },
    });
    directionId = direction.id;
  });

  const fields = (effectiveMonth: string, rules: object = {}) => ({
    effectiveMonth,
    rules: { ...INITIAL_PAYROLL_RULES, ...rules },
    reason: 'Согласовано с финансистом',
  });
  const body = (effectiveMonth: string, rules?: object) => ({
    ...fields(effectiveMonth, rules),
    directionId,
    idempotencyKey: randomUUID(),
  });
  const create = async (effectiveMonth: string, rules?: object) =>
    dataOf<Version>(
      await ceo.post(PATH, body(effectiveMonth, rules)).expect(201),
    );
  const publication = (version: number) => ({
    version,
    reason: 'Приказ',
    idempotencyKey: randomUUID(),
  });
  const publish = async ({ id, version }: Version) =>
    dataOf<Version>(
      await ceo.post(`${PATH}/${id}/publish`, publication(version)).expect(200),
    );
  const effective = async (month: string) =>
    dataOf<Effective>(
      await ceo
        .get(`${PATH}/effective?directionId=${directionId}&month=${month}`)
        .expect(200),
    );
  const statuses = async () =>
    dataOf<{ items: Version[] }>(
      await ceo.get(`${PATH}?directionId=${directionId}`).expect(200),
    ).items.map((row) => [row.versionNo, row.effectiveMonth, row.status]);

  it('без версий действуют начальные правила; черновик на месяц не влияет', async () => {
    expect(await effective('2027-01-01')).toMatchObject({
      rules: INITIAL_PAYROLL_RULES,
      version: null,
      draft: null,
    });

    const draft = await create('2027-01-01', {
      percentCarryover: 'FIX_AT_CLOSE',
    });

    expect(await effective('2027-01-01')).toMatchObject({
      rules: INITIAL_PAYROLL_RULES,
      version: null,
      draft: { id: draft.id, status: 'DRAFT', publishedByName: null },
    });
  });

  it('версия действует со своего месяца; следующая не меняет прошлые месяцы', async () => {
    const first = await publish(
      await create('2027-02-01', { periodRateCalendar: 'PRODUCTION_CALENDAR' }),
    );
    const second = await publish(
      await create('2027-04-01', { statementSelfApproval: false }),
    );

    expect((await effective('2027-01-01')).version).toBeNull();
    expect(await effective('2027-03-01')).toMatchObject({
      version: { id: first.id, status: 'PUBLISHED' },
      rules: { periodRateCalendar: 'PRODUCTION_CALENDAR' },
    });
    expect(await effective('2027-05-01')).toMatchObject({
      version: { id: second.id },
      rules: { periodRateCalendar: 'WEEKDAYS', statementSelfApproval: false },
    });
  });

  it('публикация заменяет версии с того же месяца и позже, более ранние остаются', async () => {
    await publish(await create('2027-02-01'));
    await publish(await create('2027-04-01'));
    await publish(await create('2027-06-01'));

    await publish(await create('2027-04-01', { salaryHireMonth: 'MANUAL' }));

    expect(await statuses()).toEqual([
      [4, '2027-04-01', 'PUBLISHED'],
      [3, '2027-06-01', 'ARCHIVED'],
      [2, '2027-04-01', 'ARCHIVED'],
      [1, '2027-02-01', 'PUBLISHED'],
    ]);
  });

  it('черновик один: второй отклоняется, правка требует последнюю версию записи', async () => {
    const draft = await create('2027-02-01');
    const second = await ceo.post(PATH, body('2027-03-01')).expect(409);
    expect(errorOf(second).code).toBe('PAYROLL_RULES_DRAFT_EXISTS');

    const change = {
      version: draft.version,
      effectiveMonth: '2027-03-01',
      rules: { ...INITIAL_PAYROLL_RULES, salaryChangeMonth: 'MANUAL' },
      reason: 'Уточнение',
    };
    const updated = dataOf<Version>(
      await ceo.put(`${PATH}/${draft.id}`, change).expect(200),
    );
    expect(updated).toMatchObject({
      effectiveMonth: '2027-03-01',
      version: draft.version + 1,
      rules: { salaryChangeMonth: 'MANUAL' },
    });
    const stale = await ceo.put(`${PATH}/${draft.id}`, change).expect(409);
    expect(errorOf(stale).code).toBe('CONCURRENT_MODIFICATION');
  });

  it('опубликованную версию нельзя изменить или опубликовать снова', async () => {
    const row = await publish(await create('2027-02-01'));

    const edit = await ceo
      .put(`${PATH}/${row.id}`, {
        ...fields('2027-03-01'),
        version: row.version,
      })
      .expect(409);
    expect(errorOf(edit).code).toBe('PAYROLL_RULES_PUBLISHED');
    const again = await ceo
      .post(`${PATH}/${row.id}/publish`, publication(row.version))
      .expect(409);
    expect(errorOf(again).code).toBe('PAYROLL_RULES_PUBLISHED');
    await expect(
      t.prisma.payrollRuleSet.update({
        where: { id: row.id },
        data: { statementSelfApproval: false },
      }),
    ).rejects.toThrow('immutable');
  });

  it('повтор запроса с тем же ключом не создаёт и не публикует второй раз', async () => {
    const request = body('2027-02-01');
    const first = dataOf<Version>(await ceo.post(PATH, request).expect(201));
    const repeated = dataOf<Version>(await ceo.post(PATH, request).expect(201));
    expect(repeated).toEqual(first);
    const reused = await ceo
      .post(PATH, { ...request, effectiveMonth: '2027-03-01' })
      .expect(409);
    expect(errorOf(reused).code).toBe('IDEMPOTENCY_KEY_REUSED');

    const command = publication(first.version);
    const send = () => ceo.post(`${PATH}/${first.id}/publish`, command);
    const published = dataOf<Version>(await send().expect(200));
    expect(dataOf<Version>(await send().expect(200))).toEqual(published);
    expect(
      await t.prisma.auditLog.count({
        where: { entityType: 'PayrollRuleSet', entityId: first.id },
      }),
    ).toBe(2);
  });

  it('автор, публикация и причина видны в истории и в журнале', async () => {
    const row = await publish(await create('2027-02-01'));

    expect(row).toMatchObject({ reason: 'Приказ', status: 'PUBLISHED' });
    expect(row.publishedByName).toBe(row.createdByName);
    const entry = await t.prisma.auditLog.findFirstOrThrow({
      where: { entityType: 'PayrollRuleSet', entityId: row.id },
      orderBy: { id: 'desc' },
    });
    expect(entry).toMatchObject({
      actorUserId: actorId,
      changes: { status: { from: 'DRAFT', to: 'PUBLISHED' } },
    });
  });

  it('месяц не с первого числа, лишнее значение и AdWave отклоняются', async () => {
    await ceo.post(PATH, body('2027-02-15')).expect(400);
    await ceo
      .post(PATH, body('2027-02-01', { salaryHireMonth: 'FORMULA' }))
      .expect(400);
    const adwave = await ceo
      .post(PATH, { ...body('2027-02-01'), directionId: t.directions.ADWAVE })
      .expect(422);
    expect(errorOf(adwave).code).toBe('PRODUCTION_DIRECTION_UNAVAILABLE');
  });

  it('читает только тот, кому открыты финансовые настройки', async () => {
    const { api } = await salesActor(t, [Role.PERFORMER]);
    await api.get(`${PATH}?directionId=${directionId}`).expect(403);
    await api.post(PATH, body('2027-02-01')).expect(403);
  });

  describe('подтверждённый месяц', () => {
    const MONTH = '2026-11-01';
    const confirm = () => ({
      where: { month: new Date(MONTH) },
      data: {
        status: 'CONFIRMED' as const,
        confirmedById: actorId,
        confirmedAt: new Date(),
      },
    });

    it('публикация ждёт подтверждение месяца и отклоняется; следующий месяц доступен', async () => {
      await ensureAccrualPeriod(t.prisma, MONTH);
      const draft = await create(MONTH);

      const response = await raceAfter(
        t.prisma,
        (tx) =>
          tx.$queryRaw`SELECT 1 FROM "accrual_periods"
            WHERE "month" = ${MONTH}::date FOR UPDATE`,
        () => ceo.post(`${PATH}/${draft.id}/publish`, publication(1)),
        (tx) => tx.accrualPeriod.update(confirm()),
      );

      expect(errorOf(response).code).toBe('PAYROLL_RULES_MONTH_LOCKED');
      expect(await effective('2027-01-01')).toMatchObject({
        earliestMonth: '2026-12-01',
        draft: { id: draft.id, version: 1 },
      });
      const moved = dataOf<Version>(
        await ceo
          .put(`${PATH}/${draft.id}`, { ...fields('2026-12-01'), version: 1 })
          .expect(200),
      );
      expect((await publish(moved)).status).toBe('PUBLISHED');
    });
  });
});
