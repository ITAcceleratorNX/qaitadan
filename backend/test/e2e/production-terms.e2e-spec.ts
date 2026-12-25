import { type TestApp, createTestApp } from '../support/app';
import { createEmployee } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';
import { Role } from '../support/roles';

const FROM = '2026-12-01';
const REASON = 'Согласованы условия Production';
const RATE = {
  scheme: 'PER_PROJECT',
  perProjectAmount: '80000',
  reason: REASON,
  validFrom: FROM,
};
const COMMISSION = {
  scheme: 'COMMISSION',
  commissionPercent: '5.5',
  reason: REASON,
  validFrom: FROM,
};

/** ТЗ Production 3.1 §3: период ставки, процент, комиссия и тариф по длительности. */
describe('Условия оплаты Production (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let employeeId: string;
  let specializationId: string;
  let reels: string;
  const path = () => `/employees/${employeeId}/payment-terms`;
  const add = async (body: object) =>
    dataOf<Record<string, unknown> & { id: string }>(
      await ops.post(path(), body).expect(201),
    );
  const refused = async (body: object) =>
    errorOf(await ops.post(path(), body).expect(422)).code;

  beforeAll(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    ({ id: specializationId } = await t.prisma.specialization.findUniqueOrThrow(
      { where: { code: 'VIDEO_EDITOR' } },
    ));
    ({ id: reels } = await t.prisma.workUnit.update({
      where: { code: 'REELS' },
      data: { tracksDuration: true },
    }));
  });
  beforeEach(async () => {
    ({ id: employeeId } = await createEmployee(t.prisma, {
      directions: { create: { directionId: t.directions.QAITADAN } },
      specializations: { create: { specializationId } },
    }));
  });
  afterAll(async () => {
    await t.close();
  });

  it('прежний запрос без новых полей сохраняет прежний смысл ставки', async () => {
    expect(await add(RATE)).toMatchObject({
      rateBasis: 'CONTRACT_PERIOD',
      payPercentSource: 'NOT_APPLIED',
      overLimitRule: null,
    });
  });

  it('невыбранные правила сохраняются как пропуск, а новая версия их уточняет', async () => {
    const saved = await add({
      ...RATE,
      rateBasis: null,
      payPercentSource: null,
    });
    expect(saved).toMatchObject({ rateBasis: null, payPercentSource: null });

    const next = dataOf<{ id: string }>(
      await ops
        .post(`${path()}/${saved.id}/versions`, {
          ...RATE,
          validFrom: '2026-12-16',
          rateBasis: 'CONTRACT_PERIOD',
          payPercentSource: 'PLAN_COMPLETION',
          overLimitRule: 'CAP_AT_100',
        })
        .expect(201),
    );
    expect(next).toMatchObject({
      payPercentSource: 'PLAN_COMPLETION',
      overLimitRule: 'CAP_AT_100',
    });
    // Прежняя версия закончилась накануне и не переписана
    expect(
      dataOf(await ops.get(`${path()}/${saved.id}`).expect(200)),
    ).toMatchObject({ validTo: '2026-12-15', payPercentSource: null });

    // Версия без этих полей продолжает прежние правила
    expect(
      dataOf(
        await ops
          .post(`${path()}/${next.id}/versions`, {
            ...RATE,
            perProjectAmount: '90000',
            validFrom: '2027-01-01',
          })
          .expect(201),
      ),
    ).toMatchObject({
      perProjectAmount: '90000.00',
      payPercentSource: 'PLAN_COMPLETION',
      overLimitRule: 'CAP_AT_100',
    });
  });

  it('комиссия: процент без базы и события сохраняется, но остаётся неполным', async () => {
    const sales = await createEmployee(t.prisma, { isProjectPerformer: false });
    employeeId = sales.id;
    expect(await add(COMMISSION)).toMatchObject({
      scheme: 'COMMISSION',
      commissionPercent: '5.5',
      commissionBase: null,
      commissionEvent: null,
      commissionOnProlongation: null,
      rateBasis: null,
    });
    // Вторая комиссия на те же даты в той же области недопустима
    expect(errorOf(await ops.post(path(), COMMISSION).expect(409)).code).toBe(
      'PAYMENT_TERMS_EXIST',
    );
  });

  it('согласованный ноль — это значение, а не пропуск', async () => {
    expect(await add({ ...RATE, perProjectAmount: '0' })).toMatchObject({
      perProjectAmount: '0.00',
    });
    expect(await add({ ...COMMISSION, commissionPercent: '0' })).toMatchObject({
      commissionPercent: '0',
    });
  });

  it.each([
    [
      'процент у оклада',
      { scheme: 'FIXED', fixedAmount: '1', payPercentSource: 'MANUAL' },
    ],
    ['правило выше 100 % без процента', { ...RATE, overLimitRule: 'ACTUAL' }],
    ['комиссия выше 100 %', { ...COMMISSION, commissionPercent: '101' }],
    ['комиссия без процента', { ...COMMISSION, commissionPercent: null }],
    ['комиссия вместе с суммой', { ...COMMISSION, perProjectAmount: '1' }],
  ])('отклоняет: %s', async (_name, body) => {
    expect(await refused({ reason: REASON, validFrom: FROM, ...body })).toBe(
      'PAYMENT_TERMS_FIELDS_INVALID',
    );
  });

  describe('тариф по длительности ролика', () => {
    const tiers = [
      {
        fromVolume: '0',
        toVolume: '45',
        fromInclusive: true,
        toInclusive: false,
        rate: '5000',
      },
      {
        fromVolume: '45',
        toVolume: null,
        fromInclusive: true,
        toInclusive: false,
        rate: '7000',
      },
    ];
    const piece = () => ({
      scheme: 'PER_UNIT',
      workUnitId: reels,
      tierBasis: 'ITEM_DURATION',
      tiers,
      reason: REASON,
      validFrom: FROM,
      specializationId,
      directionId: t.directions.QAITADAN,
    });

    it('для 45 секунд подходит ровно одна ставка', async () => {
      expect(await add(piece())).toMatchObject({
        tierBasis: 'ITEM_DURATION',
        tierUnit: null,
      });
      const query = new URLSearchParams({
        scheme: 'PER_UNIT',
        date: FROM,
        directionId: t.directions.QAITADAN,
        specializationId,
        workUnitId: reels,
        volume: '45',
      });
      expect(
        dataOf(await ops.get(`${path()}/applicable?${query}`).expect(200)),
      ).toMatchObject({ applicableTier: { rate: '7000.00' } });
    });

    it('секунды — только целые, а единица должна хранить длительность', async () => {
      expect(
        await refused({
          ...piece(),
          tiers: [{ ...tiers[0], toVolume: '45.5' }],
        }),
      ).toBe('PAYMENT_TERMS_FIELDS_INVALID');
      const { id: workUnitId } = await t.prisma.workUnit.create({
        data: { code: 'NO_DURATION', name: 'Макет', quantityPrecision: 0 },
      });
      expect(await refused({ ...piece(), workUnitId })).toBe(
        'TIER_DURATION_UNIT_INVALID',
      );
    });

    it('пересечение диапазонов отклоняется', async () => {
      expect(
        await refused({
          ...piece(),
          tiers: [{ ...tiers[0], toInclusive: true }, tiers[1]],
        }),
      ).toBe('PAYMENT_TERMS_FIELDS_INVALID');
    });
  });

  it('базовая ставка хранит те же правила как заготовку', async () => {
    const ceo = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.CEO),
    );
    const body = {
      specializationId,
      directionId: t.directions.QAITADAN,
      scheme: 'PER_PROJECT',
      ratePerProject: '80000',
      payPercentSource: 'PLAN_COMPLETION',
      overLimitRule: 'CAP_AT_100',
      validFrom: FROM,
      reason: REASON,
    };
    expect(
      dataOf(await ceo.post('/role-rate-cards', body).expect(201)),
    ).toMatchObject({
      rateBasis: 'CONTRACT_PERIOD',
      payPercentSource: 'PLAN_COMPLETION',
      overLimitRule: 'CAP_AT_100',
    });
    expect(
      errorOf(
        await ceo
          .post('/role-rate-cards', {
            ...body,
            validFrom: '2027-01-01',
            payPercentSource: 'NOT_APPLIED',
          })
          .expect(422),
      ).code,
    ).toBe('BASE_RATE_FIELDS_INVALID');
  });

  it('условия не создают начислений', async () => {
    await add(RATE);
    expect(await t.prisma.accrual.count()).toBe(0);
  });
});
