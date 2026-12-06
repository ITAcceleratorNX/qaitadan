import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createEmployee, createPaymentTerm } from '../support/factories';
import { financeFixture, accrualData } from '../support/finance';
interface AccrualView {
  id: string;
  amount: string;
  currency: string;
  amountKzt: string;
  basis?: { fixedAmount: string };
  paymentTermId?: string;
}
interface Page {
  items: AccrualView[];
  meta: { total: number };
}
describe('Финансы: личные суммы и отдельное основание', () => {
  let t: TestApp;
  let ops: ApiClient;
  let fixture: Awaited<ReturnType<typeof financeFixture>>;
  beforeAll(async () => {
    t = await createTestApp();
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    fixture = await financeFixture(t.prisma);
  });
  afterAll(async () => {
    await t.close();
  });
  async function personal(role: Role, roles: Role[] = [role]) {
    const actor = await salesActor(t, roles, [t.directions.ADWAVE]);
    const employee = await createEmployee(t.prisma, { userId: actor.user.id });
    const term = await createPaymentTerm(t.prisma, employee.id);
    const row = await t.prisma.accrual.create({
      data: accrualData(employee.id, fixture.actorId, {
        paymentTermId: term.id,
        projectId: fixture.project.id,
      }),
    });
    return { ...actor, employee, term, row };
  }
  it('исполнитель получает только свои суммы без ставок, а фильтр чужого сотрудника не раскрывает total', async () => {
    const own = await personal(Role.PERFORMER);
    const other = await personal(Role.PERFORMER);
    const page = dataOf<Page>(
      await own.api.get('/finance/accruals').expect(200),
    );
    expect(page.meta.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      id: own.row.id,
      amount: '123.45',
      amountKzt: '123.45',
    });
    for (const name of [
      'basis',
      'paymentTermId',
      'taskAcceptanceId',
      'idempotencyKey',
      'comment',
      'parent',
      'project',
      'employee',
    ])
      expect(page.items[0]).not.toHaveProperty(name);
    const filtered = dataOf<Page>(
      await own.api
        .get(`/finance/accruals?employeeId=${other.employee.id}`)
        .expect(200),
    );
    expect(filtered.meta.total).toBe(0);
    expect(filtered.items).toEqual([]);
    await own.api.get(`/finance/accruals/${other.row.id}`).expect(404);
    await own.api
      .get(`/employees/${own.employee.id}/payment-terms`)
      .expect(403);
  });
  it('РОП читает свою мотивацию и своё основание независимо от направления личной записи', async () => {
    const own = await personal(Role.SALES_HEAD);
    const view = dataOf<AccrualView>(
      await own.api.get(`/finance/accruals/${own.row.id}`).expect(200),
    );
    expect(view.basis?.fixedAmount).toBe('250000.00');
    expect(view.paymentTermId).toBe(own.term.id);
    await own.api.get(`/finance/accruals?accrualMonth=2026-12-02`).expect(400);
    await own.api.get('/finance/accruals?kind=INVALID').expect(400);
  });
  it.each([
    Role.CEO,
    Role.OPERATIONS_DIRECTOR,
    Role.FINANCIER,
    Role.ACCOUNTANT,
  ])(
    '%s читает все начисления и только основание, без полной карточки условий',
    async (role) => {
      const own = await personal(Role.PERFORMER);
      const reader = await salesActor(t, [role]);
      const view = dataOf<AccrualView>(
        await reader.api.get(`/finance/accruals/${own.row.id}`).expect(200),
      );
      expect(view.basis?.fixedAmount).toBe('250000.00');
      expect(view).not.toHaveProperty('parent');
      if (role === Role.FINANCIER || role === Role.ACCOUNTANT)
        await reader.api
          .get(`/employees/${own.employee.id}/payment-terms`)
          .expect(403);
    },
  );
  it.each([
    Role.ADMIN,
    Role.TEAM_LEAD,
    Role.OPERATIONS_MARKETER,
    Role.SALES,
    Role.LAWYER,
  ])(
    '%s не получает финансовый доступ через участие или ссылку',
    async (role) => {
      const actor = await salesActor(t, [role]);
      await actor.api.get('/finance/accruals').expect(403);
      await actor.api.get('/finance/invoices').expect(403);
    },
  );
  it('совмещение исполнителя и финансиста разрешает суммы и основание всех, но не полные условия оплаты', async () => {
    const mixed = await personal(Role.PERFORMER, [
      Role.PERFORMER,
      Role.FINANCIER,
    ]);
    const other = await personal(Role.PERFORMER);
    const view = dataOf<AccrualView>(
      await mixed.api.get(`/finance/accruals/${other.row.id}`).expect(200),
    );
    expect(view.basis?.fixedAmount).toBe('250000.00');
    await mixed.api
      .get(`/employees/${other.employee.id}/payment-terms`)
      .expect(403);
  });
  it('отвязка учётной записи отзывает личные суммы со старым токеном', async () => {
    const own = await personal(Role.PERFORMER);
    await t.prisma.employee.update({
      where: { id: own.employee.id },
      data: { userId: null },
    });
    await own.api.get(`/finance/accruals/${own.row.id}`).expect(404);
    expect(
      dataOf<Page>(await own.api.get('/finance/accruals').expect(200)).meta
        .total,
    ).toBe(0);
  });
  it('параметры читает только руководство; запись закрыта до финансового ТЗ', async () => {
    const view = dataOf<{ items: { id: string; avgAgencyCheck: string }[] }>(
      await ops.get('/finance/parameter-sets?limit=1').expect(200),
    );
    expect(view.items).toHaveLength(1);
    expect(typeof view.items[0]?.avgAgencyCheck).toBe('string');
    for (const role of [
      Role.FINANCIER,
      Role.ACCOUNTANT,
      Role.SALES_HEAD,
      Role.PERFORMER,
      Role.ADMIN,
    ])
      await (
        await salesActor(t, [role])
      ).api
        .get('/finance/parameter-sets')
        .expect(403);
    await ops.post('/finance/parameter-sets', {}).expect(404);
    await ops.post('/finance/accruals', {}).expect(404);
  });
  it('счета, оплаты и график читаются страницами без раскрытия проекта', async () => {
    const projectId = fixture.project.id;
    const invoice = await t.prisma.invoice.create({
      data: {
        projectId,
        number: 'SYNTHETIC-1',
        amount: '100.10',
        currency: 'USD',
      },
    });
    await t.prisma.payment.create({
      data: {
        projectId,
        invoiceId: invoice.id,
        amount: '50.05',
        currency: 'USD',
        paidAt: new Date('2026-12-01'),
      },
    });
    await t.prisma.paymentScheduleItem.create({
      data: {
        projectId,
        amount: '100.10',
        currency: 'USD',
        dueDate: new Date('2026-12-05'),
      },
    });
    const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    for (const resource of ['invoices', 'payments', 'schedule']) {
      const result = dataOf<{
        items: { currency: string }[];
        meta: { total: number };
      }>(
        await accountant
          .get(`/finance/${resource}?projectId=${projectId}&limit=1`)
          .expect(200),
      );
      expect(result.meta.total).toBe(1);
      expect(result.items[0]?.currency).toBe('USD');
      expect(result.items[0]).not.toHaveProperty('project');
    }
  });
});
