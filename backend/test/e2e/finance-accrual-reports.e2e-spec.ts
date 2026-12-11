import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createRole, loginWithRole } from '../support/role-settings';
import { projectActor } from '../support/projects';
import { accrualData, ensureAccrualPeriod } from '../support/finance';

/** Месяцы только этого файла: база общая для всех e2e-тестов. */
const BASE_MONTH = '2029-02-01';
const MONTH = '2029-03-01';
const COMPARISON = '/finance/accruals/comparison';
const EXPORT = '/finance/accruals/export';

interface Amounts {
  count: number;
  amountKzt: string;
  baseCount: number;
  baseAmountKzt: string;
  deltaKzt: string;
}
interface Comparison {
  month: string;
  baseMonth: string;
  rows: (Amounts & { kind: string })[];
  total: Amounts;
}

/**
 * ТЗ финансов §3 (P1): сравнение месяцев по видам и выгрузка CSV. Те же фильтры и область,
 * что у реестра; колонки расчёта — только с правом на основания; выгрузка не выдаётся
 * по умолчанию никому.
 */
describe('Финансы: сравнение месяцев и выгрузка', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let exporter: ApiClient;
  let basisExporter: ApiClient;
  let performer: Awaited<ReturnType<typeof projectActor>>;
  let other: Awaited<ReturnType<typeof projectActor>>;
  const name = `Выгрузкина ${randomUUID().slice(0, 8)}`;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2029-04-02T08:00:00Z')),
    });
    const director = await salesActor(t, [Role.CEO]);
    ceo = director.api;
    const exportGrant = {
      resource: 'accrual_export',
      level: 'ALLOWED',
      scope: 'ALL',
    };
    const login = async (level: 'READ' | 'BASIS') =>
      (
        await loginWithRole(
          t,
          (
            await createRole(ceo, {
              grants: [
                { resource: 'accruals', level, scope: 'ALL' },
                exportGrant,
              ],
            })
          ).id,
        )
      ).api;
    exporter = await login('READ');
    basisExporter = await login('BASIS');

    performer = await projectActor(t, Role.PERFORMER);
    other = await projectActor(t, Role.PERFORMER);
    await t.prisma.employee.update({
      where: { id: performer.employee.id },
      data: { fullName: name },
    });
    for (const month of [BASE_MONTH, MONTH])
      await ensureAccrualPeriod(t.prisma, month);
    const line = (
      employeeId: string,
      month: string,
      amount: string | null,
      status: 'APPROVED' | 'DRAFT' | 'CANCELLED' | 'NEEDS_REVIEW',
    ) =>
      t.prisma.accrual.create({
        data: accrualData(employeeId, director.user.id, {
          accrualMonth: new Date(month),
          amount,
          amountKzt: amount,
          status,
          quantity: '2',
          formulaVersion: 'accruals-v1',
          ...(status === 'APPROVED'
            ? { approvedById: director.user.id, approvedAt: new Date() }
            : {}),
          ...(status === 'NEEDS_REVIEW'
            ? { blockerCode: 'RATE_NOT_AGREED' as const }
            : {}),
        }),
      });
    await line(performer.employee.id, BASE_MONTH, '100000.00', 'APPROVED');
    await line(performer.employee.id, BASE_MONTH, '50000.00', 'CANCELLED');
    await line(performer.employee.id, MONTH, '130000.00', 'DRAFT');
    await line(performer.employee.id, MONTH, null, 'NEEDS_REVIEW');
    await line(other.employee.id, MONTH, '999.00', 'DRAFT');
  });
  afterAll(async () => {
    await t.close();
  });

  const query = (params: Record<string, string>) =>
    `?${new URLSearchParams(params).toString()}`;

  it('сравнение по видам: отменённые не считаются, строка без суммы — только в количестве', async () => {
    const comparison = dataOf<Comparison>(
      await ceo
        .get(
          `${COMPARISON}${query({ month: MONTH, baseMonth: BASE_MONTH, employeeId: performer.employee.id })}`,
        )
        .expect(200),
    );
    const manual = {
      count: 2,
      amountKzt: '130000.00',
      baseCount: 1,
      baseAmountKzt: '100000.00',
      deltaKzt: '30000.00',
    };
    expect(comparison).toEqual({
      month: MONTH,
      baseMonth: BASE_MONTH,
      rows: [{ kind: 'MANUAL', ...manual }],
      total: manual,
    });
  });

  it('исполнитель сравнивает только свои строки', async () => {
    const own = dataOf<Comparison>(
      await performer.api
        .get(`${COMPARISON}${query({ month: MONTH, baseMonth: BASE_MONTH })}`)
        .expect(200),
    );
    expect(own.total).toMatchObject({ amountKzt: '130000.00', count: 2 });
    const foreign = dataOf<Comparison>(
      await performer.api
        .get(
          `${COMPARISON}${query({ month: MONTH, baseMonth: BASE_MONTH, employeeId: other.employee.id })}`,
        )
        .expect(200),
    );
    expect(foreign.rows).toEqual([]);
  });

  it('поиск реестра по ФИО сотрудника', async () => {
    const page = dataOf<{ items: { employeeName: string }[] }>(
      await ceo
        .get(
          `/finance/accruals${query({ accrualMonth: MONTH, q: name.toUpperCase() })}`,
        )
        .expect(200),
    );
    expect(page.items.map((row) => row.employeeName)).toEqual([name, name]);
  });

  it('выгрузка не выдаётся по умолчанию: даже CEO получает 403', async () => {
    await ceo.get(`${EXPORT}${query({ accrualMonth: MONTH })}`).expect(403);
    await performer.api.get(EXPORT).expect(403);
  });

  it('CSV по фильтрам реестра; колонки расчёта — только с правом на основания', async () => {
    const filter = query({
      accrualMonth: MONTH,
      employeeId: performer.employee.id,
    });
    const plain = await exporter.get(`${EXPORT}${filter}`).expect(200);
    expect(plain.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(plain.headers['content-disposition']).toBe(
      'attachment; filename="accruals-2029-03.csv"',
    );
    const lines = plain.text
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split('\r\n');
    expect(lines[0]?.split(';')).toHaveLength(9);
    expect(lines.slice(1).sort()).toEqual(
      [
        `2029-03;${name};;Ручное начисление;Черновик;130000.00;KZT;130000.00;`,
        `2029-03;${name};;Ручное начисление;Требует уточнения;;KZT;;Ставка не согласована`,
      ].sort(),
    );

    const withBasis = await basisExporter.get(`${EXPORT}${filter}`).expect(200);
    const [header, ...rows] = withBasis.text
      .replace(/^\uFEFF/, '')
      .trimEnd()
      .split('\r\n');
    expect(header?.split(';')).toHaveLength(16);
    expect(rows.every((row) => row.includes(';2;;;;;accruals-v1;'))).toBe(true);
  });
});
