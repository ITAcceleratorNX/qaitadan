import { type TestApp, createTestApp } from '../support/app';
import { createEmployee } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';
import { createRole, loginWithRole } from '../support/role-settings';
import { Role } from '../support/roles';

const DATE = '2026-01-01';
const REASON = 'Согласовано изменение условий оплаты';
const FIXED = {
  scheme: 'FIXED',
  fixedAmount: '300000',
  plannedProjectsPerPerson: 5,
  reason: REASON,
};

describe('Области и версии индивидуальной оплаты (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let employeeId: string;
  let specializationId: string;
  let workUnitId: string;
  let tierUnitId: string;
  const path = () => `/employees/${employeeId}/payment-terms`;

  beforeAll(async () => {
    t = await createTestApp();
    ops = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.OPERATIONS_DIRECTOR),
    );
    ({ id: specializationId } = await t.prisma.specialization.findUniqueOrThrow(
      { where: { code: 'VIDEO_EDITOR' } },
    ));
    ({ id: workUnitId } = await t.prisma.workUnit.findUniqueOrThrow({
      where: { code: 'REELS' },
    }));
    ({ id: tierUnitId } = await t.prisma.workUnit.create({
      data: { code: 'TEST_SECONDS', name: 'Секунды', quantityPrecision: 0 },
    }));
  });

  beforeEach(async () => {
    ({ id: employeeId } = await createEmployee(t.prisma, {
      directions: {
        create: [
          { directionId: t.directions.QAITADAN },
          { directionId: t.directions.ADWAVE },
        ],
      },
      specializations: { create: { specializationId } },
    }));
  });

  afterAll(async () => {
    await t.close();
  });

  it('резолвит один тариф по области и дате, сохраняя независимый оклад', async () => {
    const salary = dataOf<{ id: string }>(
      await ops.post(path(), { ...FIXED, validFrom: DATE }).expect(201),
    );
    const variable = {
      scheme: 'PER_PROJECT',
      perProjectAmount: '50000',
      reason: REASON,
    };
    await ops.post(path(), { ...variable, validFrom: DATE }).expect(201);
    await ops
      .post(path(), {
        ...variable,
        specializationId,
        validFrom: DATE,
        perProjectAmount: '60000',
      })
      .expect(201);
    await ops
      .post(path(), {
        ...variable,
        specializationId,
        directionId: t.directions.QAITADAN,
        validFrom: '2026-04-01',
        perProjectAmount: '70000',
      })
      .expect(201);

    const applicable = async (date: string, directionId: string) =>
      dataOf(
        await ops
          .get(
            `${path()}/applicable?${new URLSearchParams({
              scheme: 'PER_PROJECT',
              date,
              directionId,
              specializationId,
            })}`,
          )
          .expect(200),
      );
    expect(await applicable('2025-12-31', t.directions.QAITADAN)).toBeNull();
    expect(await applicable('2026-03-31', t.directions.QAITADAN)).toMatchObject(
      { perProjectAmount: '60000.00' },
    );
    expect(await applicable('2026-04-01', t.directions.QAITADAN)).toMatchObject(
      { perProjectAmount: '70000.00' },
    );
    // В AdWave обычные условия не действуют (ADR-39)
    expect(await applicable('2026-04-01', t.directions.ADWAVE)).toBeNull();
    expect(
      dataOf(await ops.get(`${path()}/${salary.id}`).expect(200)),
    ).toMatchObject({
      fixedAmount: '300000.00',
      plannedProjectsPerPerson: 5,
      validTo: null,
    });

    const conflict = await ops
      .post(path(), {
        ...FIXED,
        scheme: 'FIXED_PLUS_PER_PROJECT',
        perProjectAmount: '50000',
        validFrom: '2026-05-01',
      })
      .expect(409);
    expect(errorOf(conflict).code).toBe('PAYMENT_TERMS_EXIST');
    expect(
      dataOf(await ops.get(`${path()}/${salary.id}`).expect(200)),
    ).toMatchObject({ validTo: null });
  });

  it('проверяет пересечения и включённость границ диапазонов в своей единице', async () => {
    const tiers = [
      {
        fromVolume: '0',
        toVolume: '45',
        fromInclusive: true,
        toInclusive: false,
        rate: '3500',
      },
      {
        fromVolume: '45',
        toVolume: null,
        fromInclusive: true,
        toInclusive: false,
        rate: '5500',
      },
    ];
    const body = {
      scheme: 'PER_UNIT',
      workUnitId,
      tierUnitId,
      reason: REASON,
      validFrom: DATE,
    };
    for (const first of [
      { ...tiers[0], toInclusive: true },
      { ...tiers[0], toVolume: '44.5' },
    ]) {
      await ops.post(path(), { ...body, tiers: [first, tiers[1]] }).expect(422);
    }
    const term = dataOf<{ id: string }>(
      await ops.post(path(), { ...body, tiers }).expect(201),
    );
    const query = new URLSearchParams({
      scheme: 'PER_UNIT',
      specializationId,
      directionId: t.directions.QAITADAN,
      workUnitId,
      date: DATE,
      volume: '45',
    });
    const response = await ops.get(`${path()}/applicable?${query}`).expect(200);
    expect(dataOf(response)).toMatchObject({
      id: term.id,
      tierUnit: { id: tierUnitId },
      unitRate: null,
      applicableTier: { rate: '5500.00' },
    });
    query.set('volume', '44');
    expect(
      dataOf(await ops.get(`${path()}/applicable?${query}`).expect(200)),
    ).toMatchObject({
      applicableTier: { rate: '3500.00' },
    });
    query.delete('volume');
    expect(
      dataOf(await ops.get(`${path()}/applicable?${query}`).expect(200)),
    ).toBeNull();
  });

  it('хранит снимок базовой ставки, причину, автора и историю по ID', async () => {
    const baseRate = await t.prisma.roleRateCard.create({
      data: {
        scheme: 'PER_PROJECT',
        specializationId,
        ratePerProject: '50000',
        validFrom: new Date(DATE),
        reason: REASON,
      },
    });
    const body = {
      scheme: 'PER_PROJECT',
      specializationId,
      perProjectAmount: '55000',
      baseRateCardId: baseRate.id,
      validFrom: DATE,
    };
    await ops.post(path(), { ...body, reason: ' ' }).expect(400);
    const { id } = dataOf<{ id: string }>(
      await ops.post(path(), { ...body, reason: REASON }).expect(201),
    );
    await t.prisma.roleRateCard.update({
      where: { id: baseRate.id },
      data: { validTo: new Date('2026-04-30') },
    });
    const next = {
      scheme: 'PER_PROJECT',
      perProjectAmount: '60000',
      validFrom: '2026-05-01',
      reason: 'Новая ставка',
    };
    await ops.post(`${path()}/${id}/versions`, next).expect(201);

    const history = dataOf<{ items: unknown[] }>(
      await ops.get(`${path()}/${id}/history`).expect(200),
    );
    expect(history.items).toMatchObject([
      {
        perProjectAmount: '60000.00',
        reason: next.reason,
        createdById: expect.any(String) as unknown,
        createdByName: expect.any(String) as unknown,
      },
      {
        id,
        perProjectAmount: '55000.00',
        baseRateCardId: baseRate.id,
        validTo: '2026-04-30',
        reason: REASON,
      },
    ]);
    const dated = dataOf<{ items: unknown[] }>(
      await ops.get(`${path()}?date=2026-04-30`).expect(200),
    );
    expect(dated.items).toMatchObject([{ id }]);
  });

  it('проверяет узкое делегированное право и область для истории и прямого ID', async () => {
    const { id } = dataOf<{ id: string }>(
      await ops.post(path(), { ...FIXED, validFrom: DATE }).expect(201),
    );
    const customRole = await createRole(ops, {
      grants: [{ resource: 'compensation', level: 'READ', scope: 'SELF' }],
    });
    const { api, session } = await loginWithRole(t, customRole.id);
    const adjacent = clientFor(
      t.server,
      await loginAs(t.server, t.prisma, Role.TEAM_LEAD),
    );
    for (const route of [
      path(),
      `${path()}/${id}`,
      `${path()}/${id}/history`,
    ]) {
      await api.get(route).expect(404);
      await adjacent.get(route).expect(403);
    }
    await t.prisma.employee.update({
      where: { id: employeeId },
      data: { userId: session.user.id },
    });
    await api.get(`${path()}/${id}`).expect(200);
    await api.get(`${path()}/${id}/history`).expect(200);
    await api
      .post(`${path()}/${id}/versions`, { ...FIXED, validFrom: '2026-02-01' })
      .expect(403);
  });
});
