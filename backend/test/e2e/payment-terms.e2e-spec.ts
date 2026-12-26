import { secondProduction } from '../support/payroll-statements';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { auditChanges } from '../support/audit';
import { createEmployee, createPaymentTerm } from '../support/factories';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  loginAs,
} from '../support/http';

interface TermView {
  id: string;
  scheme: string;
  fixedAmount: string | null;
  perProjectAmount: string | null;
  unitRate: string | null;
  workUnit: { code: string } | null;
  currency: string;
  comment: string | null;
  validFrom: string;
  validTo: string | null;
}

const ANY_ID = '00000000-0000-4000-8000-000000000000';
const FIXED = {
  scheme: 'FIXED',
  fixedAmount: '300000.50',
  reason: 'Согласованы условия оплаты',
};

describe('Условия оплаты сотрудника (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let workUnitId: string;

  beforeAll(async () => {
    t = await createTestApp();
    ops = await clientOf(Role.OPERATIONS_DIRECTOR);
    ({ id: workUnitId } = await t.prisma.workUnit.findUniqueOrThrow({
      where: { code: 'REELS' },
    }));
  });

  afterAll(async () => {
    await t.close();
  });

  const clientOf = async (...roles: Role[]) =>
    clientFor(t.server, await loginAs(t.server, t.prisma, ...roles));

  const path = (employeeId: string) => `/employees/${employeeId}/payment-terms`;

  const readTerms = async (employeeId: string, client = ops) =>
    dataOf<{ items: TermView[]; meta: { total: number } }>(
      await client.get(path(employeeId)).expect(200),
    );

  const add = async (employeeId: string, validFrom: string, body = FIXED) =>
    dataOf<TermView>(
      await ops.post(path(employeeId), { ...body, validFrom }).expect(201),
    );

  describe('доступ (SEC-2, №29)', () => {
    const ROLES = Object.values(Role);
    const ALL: readonly Role[] = [Role.CEO, Role.OPERATIONS_DIRECTOR];

    it.each(ROLES)(
      'чужие условия видят только CEO и опер. директор: %s',
      async (role) => {
        const { id } = await createEmployee(t.prisma);
        await createPaymentTerm(t.prisma, id);
        const client = await clientOf(role);

        const { status } = await client.get(path(id));

        // У РОП право есть, но только на себя, поэтому чужого раздела для него нет
        const expected = role === Role.SALES_HEAD ? 404 : 403;
        expect(status).toBe(ALL.includes(role) ? 200 : expected);
      },
    );

    it.each(ROLES.filter((role) => !ALL.includes(role)))(
      'свои условия видит только РОП: %s',
      async (role) => {
        const session = await loginAs(t.server, t.prisma, role);
        const { id } = await createEmployee(t.prisma, {
          userId: session.user.id,
        });
        await createPaymentTerm(t.prisma, id);

        const response = await clientFor(t.server, session).get(path(id));

        if (role !== Role.SALES_HEAD) {
          expect(response.status).toBe(403);
          return;
        }
        expect(dataOf<{ items: TermView[] }>(response).items).toEqual([
          expect.objectContaining({ fixedAmount: '250000.00' }),
        ]);
      },
    );

    it('архивная карточка не открывает РОП его прежние условия', async () => {
      const head = await loginAs(t.server, t.prisma, Role.SALES_HEAD);
      const { id } = await createEmployee(t.prisma, {
        userId: head.user.id,
        isActive: false,
      });

      await clientFor(t.server, head).get(path(id)).expect(404);
    });

    it.each(ROLES.filter((role) => role !== Role.OPERATIONS_DIRECTOR))(
      'меняет условия только опер. директор: %s',
      async (role) => {
        const session = await loginAs(t.server, t.prisma, role);
        const own = await createEmployee(t.prisma, { userId: session.user.id });
        const term = await createPaymentTerm(t.prisma, own.id);
        const client = clientFor(t.server, session);

        await client
          .post(path(own.id), { ...FIXED, validFrom: '2026-12-01' })
          .expect(403);
        await client.put(`${path(own.id)}/${term.id}`, FIXED).expect(403);

        expect(
          await t.prisma.paymentTerm.findMany({
            where: { employeeId: own.id },
          }),
        ).toEqual([term]);
      },
    );
  });

  it('новые условия сменяют прежние, история остаётся, всё есть в журнале', async () => {
    const { id } = await createEmployee(t.prisma);
    const first = await add(id, '2026-01-01');

    const second = await add(id, '2026-12-01', {
      ...FIXED,
      fixedAmount: '350000',
    });

    expect(first).toMatchObject({
      fixedAmount: '300000.50',
      currency: 'KZT',
      validTo: null,
    });
    const { items, meta } = await readTerms(id);
    expect(meta.total).toBe(2);
    expect(
      items.map(({ fixedAmount, validFrom, validTo }) => [
        fixedAmount,
        validFrom,
        validTo,
      ]),
    ).toEqual([
      ['350000.00', '2026-12-01', null],
      ['300000.50', '2026-01-01', '2026-11-30'],
    ]);
    expect(await auditChanges(t, 'PaymentTerm', first.id)).toEqual([
      { validTo: { from: null, to: '2026-11-30' } },
    ]);
    expect(
      await t.prisma.auditLog.count({
        where: { entityId: second.id, action: 'CREATE' },
      }),
    ).toBe(1);
  });

  it('условия задним числом действуют до начала следующих', async () => {
    const { id } = await createEmployee(t.prisma);
    await add(id, '2026-01-01');
    await add(id, '2026-12-01');

    await add(id, '2026-06-01');
    await add(id, '2025-06-01');

    const { items } = await readTerms(id);
    expect(items.map((term) => [term.validFrom, term.validTo])).toEqual([
      ['2026-12-01', null],
      ['2026-06-01', '2026-11-30'],
      ['2026-01-01', '2026-05-31'],
      ['2025-06-01', '2025-12-31'],
    ]);
  });

  it('вторые условия с той же даты — 409, и прежние не меняются', async () => {
    const { id } = await createEmployee(t.prisma);
    await add(id, '2026-01-01');
    await add(id, '2026-06-01');
    const before = await readTerms(id);

    const response = await ops
      .post(path(id), { ...FIXED, validFrom: '2026-06-01' })
      .expect(409);

    expect(errorOf(response).code).toBe('PAYMENT_TERMS_EXIST');
    expect(await readTerms(id)).toEqual(before);
  });

  it('одновременные запросы не создают пересечений', async () => {
    const { id } = await createEmployee(t.prisma);
    await add(id, '2026-01-01');

    const responses = await Promise.all(
      ['2026-03-01', '2026-06-01', '2026-09-01'].map((validFrom) =>
        ops.post(path(id), { ...FIXED, validFrom }),
      ),
    );

    for (const response of responses) {
      expect([201, 409]).toContain(response.status);
    }
    const periods = (await readTerms(id)).items.reverse();
    for (const [index, { validTo }] of periods.entries()) {
      const next = periods[index + 1];
      if (next) expect(validTo && validTo < next.validFrom).toBe(true);
      else expect(validTo).toBeNull();
    }
  });

  it('разные компоненты не дублируют оклад', async () => {
    const { id } = await createEmployee(t.prisma);
    const term = await add(id, '2026-01-01');

    const response = await ops
      .post(path(id), {
        scheme: 'PER_UNIT',
        unitRate: '7000',
        workUnitId,
        currency: 'USD',
        reason: 'Согласована ставка за единицу',
        validFrom: '2026-12-01',
      })
      .expect(201);

    expect(dataOf<TermView>(response)).toMatchObject({
      scheme: 'PER_UNIT',
      fixedAmount: null,
      unitRate: '7000.00',
      workUnit: { code: 'REELS' },
      currency: 'USD',
      validFrom: '2026-12-01',
      validTo: null,
    });
    expect(
      dataOf(await ops.get(`${path(id)}/${term.id}`).expect(200)),
    ).toMatchObject({
      scheme: 'FIXED',
      fixedAmount: '300000.50',
      validTo: null,
    });
  });

  it('отбор по направлению показывает и общие условия, если их попросили', async () => {
    const { QAITADAN } = t.directions;
    const { id: SECOND } = await secondProduction(t);
    const { id } = await createEmployee(t.prisma, {
      directions: {
        create: [{ directionId: QAITADAN }, { directionId: SECOND }],
      },
    });
    const rate = (perProjectAmount: string, directionId: string | null) =>
      ops
        .post(path(id), {
          scheme: 'PER_PROJECT',
          perProjectAmount,
          directionId,
          reason: 'Согласованы условия оплаты',
          validFrom: '2026-12-01',
        })
        .expect(201);
    await rate('10000', null);
    await rate('20000', QAITADAN);
    await rate('30000', SECOND);
    const amounts = async (query: string) =>
      dataOf<{ items: TermView[] }>(
        await ops
          .get(`${path(id)}?directionId=${QAITADAN}${query}`)
          .expect(200),
      )
        .items.map((term) => term.perProjectAmount)
        .sort();

    expect(await amounts('')).toEqual(['20000.00']);
    expect(await amounts('&includeCommon=true')).toEqual([
      '10000.00',
      '20000.00',
    ]);
    await ops.get(`${path(id)}?includeCommon=да`).expect(400);
  });

  it('чужие условия нельзя исправить через карточку другого сотрудника', async () => {
    const { id } = await createEmployee(t.prisma);
    const other = await createEmployee(t.prisma);
    const term = await add(id, '2026-01-01');

    const version = { ...FIXED, validFrom: '2026-02-01' };
    await ops
      .post(`${path(other.id)}/${term.id}/versions`, version)
      .expect(404);
    await ops.post(`${path(id)}/${ANY_ID}/versions`, version).expect(404);
  });

  describe('поля зависят от схемы', () => {
    const AMOUNT = '1000';
    const unit = () => ({ unitRate: AMOUNT, workUnitId });

    it.each<[string, () => object]>([
      ['FIXED', () => ({ fixedAmount: '0' })],
      ['PER_PROJECT', () => ({ perProjectAmount: AMOUNT })],
      [
        'FIXED_PLUS_PER_PROJECT',
        () => ({ fixedAmount: AMOUNT, perProjectAmount: AMOUNT }),
      ],
      ['PER_UNIT', unit],
      ['MANUAL', () => ({ comment: 'По договорённости' })],
      ['MANUAL', () => ({ comment: 'За смену', fixedAmount: AMOUNT })],
    ])('%s принимает свои поля', async (scheme, fields) => {
      const { id } = await createEmployee(t.prisma);

      await ops
        .post(path(id), {
          scheme,
          ...fields(),
          reason: 'Согласованы условия оплаты',
          validFrom: '2026-01-01',
        })
        .expect(201);
    });

    it.each<[string, () => object]>([
      ['FIXED', () => ({})],
      ['FIXED', () => ({ fixedAmount: AMOUNT, perProjectAmount: AMOUNT })],
      ['PER_PROJECT', () => ({ fixedAmount: AMOUNT })],
      ['FIXED_PLUS_PER_PROJECT', () => ({ fixedAmount: AMOUNT })],
      ['PER_UNIT', () => ({ unitRate: AMOUNT })],
      ['PER_UNIT', () => ({ ...unit(), fixedAmount: AMOUNT })],
      ['MANUAL', () => ({ fixedAmount: AMOUNT, comment: '  ' })],
      ['MANUAL', () => ({ ...unit(), comment: 'Лишнее' })],
    ])('%s отклоняет остальные наборы', async (scheme, fields) => {
      const { id } = await createEmployee(t.prisma);

      const response = await ops
        .post(path(id), {
          scheme,
          ...fields(),
          reason: 'Согласованы условия оплаты',
          validFrom: '2026-01-01',
        })
        .expect(422);

      expect(errorOf(response).code).toBe('PAYMENT_TERMS_FIELDS_INVALID');
    });

    it('неверные значения — 400', async () => {
      const { id } = await createEmployee(t.prisma);

      for (const change of [
        { fixedAmount: 300000 },
        { fixedAmount: '-1' },
        { scheme: 'HOURLY' },
        { currency: 'USX' },
        { currency: null },
        { validFrom: '2026-02-30' },
        { validTo: '2027-01-01' },
      ]) {
        const { status } = await ops.post(path(id), {
          ...FIXED,
          validFrom: '2026-01-01',
          ...change,
        });
        expect([change, status]).toEqual([change, 400]);
      }
    });

    it('единица работ должна быть действующей', async () => {
      const { id } = await createEmployee(t.prisma);

      const response = await ops
        .post(path(id), {
          scheme: 'PER_UNIT',
          unitRate: AMOUNT,
          workUnitId: ANY_ID,
          reason: FIXED.reason,
          validFrom: '2026-01-01',
        })
        .expect(422);

      expect(errorOf(response).code).toBe('WORK_UNIT_NOT_AVAILABLE');
    });
  });

  it('несуществующий сотрудник — 404', async () => {
    await ops.get(path(ANY_ID)).expect(404);
    await ops
      .post(path(ANY_ID), { ...FIXED, validFrom: '2026-01-01' })
      .expect(404);
  });
});
