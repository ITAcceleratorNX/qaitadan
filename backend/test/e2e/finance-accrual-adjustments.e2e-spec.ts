import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createRole, loginWithRole } from '../support/role-settings';
import { projectActor } from '../support/projects';
import { accrualData, ensureAccrualPeriod } from '../support/finance';

/** Месяцы только этого файла: база общая для всех e2e-тестов. */
const CLOSED_MONTH = '2027-08-01';
const CURRENT_MONTH = '2027-09-01';

interface AccrualDetail {
  id: string;
  employeeId: string;
  kind: string;
  status: string;
  accrualMonth: string;
  amount: string | null;
  adjustsAccrualId?: string | null;
  adjustments: { id: string; amount: string; status: string }[];
  adjustedAmount: string | null;
  calculation?: { comment: string | null };
  history?: { action: string; reason: string | null }[];
}
interface Totals {
  count: number;
  byStatus: { status: string; count: number; amountKzt: string }[];
}
interface Page<T> {
  items: T[];
  meta: { total: number };
}

/**
 * ТЗ финансов §7, ADR-29 D6: подтверждённая строка и закрытый месяц не меняются,
 * исправление — подписанная корректировка в текущем открытом месяце с причиной.
 */
describe('Финансы: корректировки, реестр и детализация', () => {
  let t: TestApp;
  let financier: ApiClient;
  let adjuster: ApiClient;
  let performer: Awaited<ReturnType<typeof projectActor>>;
  let other: Awaited<ReturnType<typeof projectActor>>;
  let approvedId: string;
  let draftId: string;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2027-09-10T08:00:00Z')),
    });
    const ceo = await salesActor(t, [Role.CEO]);
    financier = (await salesActor(t, [Role.FINANCIER])).api;
    // Корректировки по умолчанию никому не выданы (ТЗ финансов §7)
    adjuster = (
      await loginWithRole(
        t,
        (
          await createRole(ceo.api, {
            grants: [
              { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
              {
                resource: 'accrual_adjustments',
                level: 'ALLOWED',
                scope: 'ALL',
              },
            ],
          })
        ).id,
      )
    ).api;
    performer = await projectActor(t, Role.PERFORMER);
    other = await projectActor(t, Role.PERFORMER);

    await ensureAccrualPeriod(t.prisma, CLOSED_MONTH);
    await ensureAccrualPeriod(t.prisma, CURRENT_MONTH);
    const line = (employeeId: string, status: 'APPROVED' | 'DRAFT') =>
      t.prisma.accrual.create({
        data: accrualData(employeeId, ceo.user.id, {
          status,
          ...(status === 'APPROVED'
            ? { approvedById: ceo.user.id, approvedAt: new Date() }
            : {}),
          accrualMonth: new Date(CLOSED_MONTH),
          amount: '100000.00',
          amountKzt: '100000.00',
        }),
      });
    approvedId = (await line(performer.employee.id, 'APPROVED')).id;
    draftId = (await line(performer.employee.id, 'DRAFT')).id;
    await line(other.employee.id, 'APPROVED');
    // Отменённый черновик остаётся в закрытом месяце; действующий черновик — в текущем
    await t.prisma.accrual.update({
      where: { id: draftId },
      data: { status: 'CANCELLED' },
    });
    draftId = (
      await t.prisma.accrual.create({
        data: accrualData(performer.employee.id, ceo.user.id, {
          status: 'DRAFT',
          accrualMonth: new Date(CURRENT_MONTH),
        }),
      })
    ).id;
    await t.prisma.accrualPeriod.update({
      where: { month: new Date(CLOSED_MONTH) },
      data: {
        status: 'CONFIRMED',
        confirmedById: ceo.user.id,
        confirmedAt: new Date('2027-09-01T08:00:00Z'),
      },
    });
    await t.prisma.accrualPeriod.update({
      where: { month: new Date(CLOSED_MONTH) },
      data: {
        status: 'CLOSED',
        closedById: ceo.user.id,
        closedAt: new Date('2027-09-02T08:00:00Z'),
      },
    });
  });
  afterAll(async () => {
    await t.close();
  });

  const adjust = (id: string, amount: string, reason = 'Перерасчёт по акту') =>
    adjuster.post(`/finance/accruals/${id}/adjustments`, { amount, reason });

  it('корректировка закрытого месяца — черновик текущего месяца; исходная строка не меняется', async () => {
    const detail = dataOf<AccrualDetail>(
      await adjust(approvedId, '-20000').expect(201),
    );
    expect(detail).toMatchObject({
      id: approvedId,
      status: 'APPROVED',
      amount: '100000.00',
      adjustedAmount: '80000.00',
    });
    expect(detail.adjustments).toEqual([
      expect.objectContaining({ amount: '-20000.00', status: 'DRAFT' }),
    ]);
    const [line] = detail.adjustments;
    const stored = await t.prisma.accrual.findUniqueOrThrow({
      where: { id: line?.id },
    });
    expect(stored).toMatchObject({
      kind: 'ADJUSTMENT',
      idempotencyKey: `adjust:${approvedId}:1`,
      accrualMonth: new Date(CURRENT_MONTH),
      comment: 'Перерасчёт по акту',
    });
    expect(
      await t.prisma.auditLog.count({
        where: {
          entityType: 'Accrual',
          entityId: line?.id,
          reason: 'Перерасчёт по акту',
        },
      }),
    ).toBe(1);
    dataOf<AccrualDetail>(await adjust(approvedId, '5000.50').expect(201));
    expect(
      dataOf<AccrualDetail>(
        await financier.get(`/finance/accruals/${approvedId}`).expect(200),
      ).adjustedAmount,
    ).toBe('85000.50');
  });

  it('отказы: черновик, ноль, отрицательный итог, корректировка корректировки, без причины', async () => {
    expect(errorOf(await adjust(draftId, '100').expect(409)).code).toBe(
      'ACCRUAL_NOT_APPROVED',
    );
    expect(errorOf(await adjust(approvedId, '0').expect(422)).code).toBe(
      'ACCRUAL_ADJUSTMENT_INVALID',
    );
    expect(
      errorOf(await adjust(approvedId, '-85000.51').expect(422)).code,
    ).toBe('ACCRUAL_ADJUSTMENT_INVALID');
    const [first] = dataOf<AccrualDetail>(
      await financier.get(`/finance/accruals/${approvedId}`).expect(200),
    ).adjustments;
    expect(errorOf(await adjust(first?.id ?? '', '1').expect(422)).code).toBe(
      'ACCRUAL_ADJUSTMENT_INVALID',
    );
    await adjuster
      .post(`/finance/accruals/${approvedId}/adjustments`, { amount: '1' })
      .expect(400);
    await adjust(randomUUID(), '1').expect(404);
  });

  it('реестр: фильтры и итог по той же области', async () => {
    const filter = `employeeId=${performer.employee.id}&kind=ADJUSTMENT`;
    const page = dataOf<Page<AccrualDetail>>(
      await financier.get(`/finance/accruals?${filter}`).expect(200),
    );
    expect(page.meta.total).toBe(2);
    expect(
      dataOf<Totals>(
        await financier.get(`/finance/accruals/totals?${filter}`).expect(200),
      ),
    ).toEqual({
      count: 2,
      byStatus: [{ status: 'DRAFT', count: 2, amountKzt: '-14999.50' }],
    });
    expect(
      dataOf<Totals>(
        await financier
          .get(`/finance/accruals/totals?directionId=${randomUUID()}`)
          .expect(200),
      ).count,
    ).toBe(0);
    await financier.get('/finance/accruals/totals?kind=PAID').expect(400);
  });

  it('исполнитель видит свои строки без основания и журнала; чужие — нет', async () => {
    const own = dataOf<AccrualDetail>(
      await performer.api.get(`/finance/accruals/${approvedId}`).expect(200),
    );
    expect(own.adjustedAmount).toBe('85000.50');
    expect(own).not.toHaveProperty('calculation');
    expect(own).not.toHaveProperty('history');
    const full = dataOf<AccrualDetail>(
      await financier.get(`/finance/accruals/${approvedId}`).expect(200),
    );
    expect(full.calculation?.comment).toBe('Синтетическое основание');
    expect(full.history).toBeDefined();

    const otherLine = await t.prisma.accrual.findFirstOrThrow({
      where: { employeeId: other.employee.id },
    });
    await performer.api.get(`/finance/accruals/${otherLine.id}`).expect(404);
    expect(
      dataOf<Totals>(
        await performer.api
          .get(`/finance/accruals/totals?employeeId=${other.employee.id}`)
          .expect(200),
      ).count,
    ).toBe(0);
  });

  it('вкладка сотрудника: по месяцам, проектам, видам и статусам в своей области', async () => {
    const groups = dataOf<
      Page<{
        accrualMonth: string;
        kind: string;
        status: string;
        count: number;
      }>
    >(
      await performer.api
        .get(`/employees/${performer.employee.id}/accruals`)
        .expect(200),
    );
    expect(
      groups.items.map((g) => [g.accrualMonth, g.kind, g.status, g.count]),
    ).toEqual([
      // Виды — в порядке перечисления в базе
      [CURRENT_MONTH, 'MANUAL', 'DRAFT', 1],
      [CURRENT_MONTH, 'ADJUSTMENT', 'DRAFT', 2],
      [CLOSED_MONTH, 'MANUAL', 'APPROVED', 1],
      [CLOSED_MONTH, 'MANUAL', 'CANCELLED', 1],
    ]);
    expect(
      dataOf<Page<unknown>>(
        await performer.api
          .get(`/employees/${other.employee.id}/accruals`)
          .expect(200),
      ).meta.total,
    ).toBe(0);
  });

  it('доступ: финансист не корректирует; в закрытом текущем месяце корректировка невозможна', async () => {
    await financier
      .post(`/finance/accruals/${approvedId}/adjustments`, {
        amount: '1',
        reason: 'Нет права',
      })
      .expect(403);
    await t.prisma.accrual.updateMany({
      where: { accrualMonth: new Date(CURRENT_MONTH), status: 'DRAFT' },
      data: { status: 'CANCELLED' },
    });
    await t.prisma.accrualPeriod.update({
      where: { month: new Date(CURRENT_MONTH) },
      data: {
        status: 'CONFIRMED',
        confirmedById: (await t.prisma.user.findFirstOrThrow()).id,
        confirmedAt: new Date('2027-09-10T07:00:00Z'),
      },
    });
    expect(errorOf(await adjust(approvedId, '1').expect(409)).code).toBe(
      'ACCRUAL_PERIOD_CLOSED',
    );
  });
});
