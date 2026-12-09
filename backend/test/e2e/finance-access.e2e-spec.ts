import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createEmployee, createPaymentTerm } from '../support/factories';
import { createRole, loginWithRole } from '../support/role-settings';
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
  it('читает утверждённые параметры отдельно от черновиков и иных финансовых прав', async () => {
    const ceo = (await salesActor(t, [Role.CEO])).api;
    await ceo
      .post(`/finance/parameter-sets/${fixture.parameters.id}/activate`, {
        reason: 'Утверждение исходной версии финансового профиля',
      })
      .expect(200);
    const created = dataOf<{ id: string }>(
      await ceo
        .post('/finance/parameter-sets', {
          name: 'План агентства на декабрь',
          effectiveFrom: '2026-12-15',
          plannedProjectsCount: 5,
          avgAgencyCheck: '2560000.00',
          taxRate: '0.02',
          monthlyAdminExpenses: '4000000.00',
          reason: 'Создание синтетического плана для проверки',
        })
        .expect(201),
    );
    await ceo
      .patch(`/finance/parameter-sets/${created.id}`, {
        version: 1,
        name: 'План агентства на декабрь',
        effectiveFrom: '2026-12-15',
        plannedProjectsCount: 5,
        avgAgencyCheck: '2560000.00',
        taxRate: '0.03',
        monthlyAdminExpenses: '4400000.00',
        reason: 'Уточнение налоговой ставки и адмрасходов',
      })
      .expect(200);
    await ceo
      .post(`/finance/parameter-sets/${created.id}/activate`, {
        reason: 'Утверждение плана агентства',
      })
      .expect(200);
    const draft = dataOf<{ id: string }>(
      await ceo
        .post('/finance/parameter-sets', {
          name: 'Черновик будущего периода',
          effectiveFrom: '2027-01-01',
          plannedProjectsCount: 1,
          avgAgencyCheck: '1.00',
          taxRate: '0.00',
          monthlyAdminExpenses: '0.00',
          reason: 'Проверка скрытия черновика',
        })
        .expect(201),
    );
    const view = dataOf<{
      items: {
        id: string;
        avgAgencyCheck: string;
        plannedRevenue: string;
        monthlyAdminExpenses: string;
        taxRate: string;
        reason: string | null;
        createdByName: string | null;
      }[];
    }>(await ops.get('/finance/parameter-sets?limit=1').expect(200));
    expect(view.items).toHaveLength(1);
    expect(typeof view.items[0]?.avgAgencyCheck).toBe('string');
    expect(view.items[0]?.plannedRevenue).toBe('12800000.00');
    expect(view.items[0]?.monthlyAdminExpenses).toBe('4400000.00');
    expect(view.items[0]?.taxRate).toBe('0.03');
    // История показывает основание последней правки и имя автора, не только id
    expect(view.items[0]?.reason).toBe(
      'Уточнение налоговой ставки и адмрасходов',
    );
    expect(view.items[0]?.createdByName).toEqual(expect.any(String));
    const activeId = view.items[0]?.id;
    for (const role of [Role.FINANCIER, Role.ACCOUNTANT]) {
      const api = (await salesActor(t, [role])).api;
      const approvedOnly = dataOf<{
        items: unknown[];
        meta: { total: number };
      }>(await api.get('/finance/parameter-sets').expect(200));
      expect(approvedOnly.items).toHaveLength(2);
      expect(approvedOnly.meta.total).toBe(2);
      await api.get(`/finance/parameter-sets/${activeId}`).expect(200);
      await api
        .get(`/finance/parameter-sets/${fixture.parameters.id}`)
        .expect(200);
      await api.get(`/finance/parameter-sets/${draft.id}`).expect(404);
      const history = dataOf<{ id: string }[]>(
        await api
          .get(`/finance/parameter-sets/${activeId}/history`)
          .expect(200),
      );
      expect(history).toHaveLength(2);
      const december = dataOf<{ id: string }>(
        await api
          .get('/finance/parameter-sets/on-date?date=2026-12-10')
          .expect(200),
      );
      expect(december.id).toBe(fixture.parameters.id);
      const laterDecember = dataOf<{ id: string }>(
        await api
          .get('/finance/parameter-sets/on-date?date=2026-12-20')
          .expect(200),
      );
      expect(laterDecember.id).toBe(activeId);
      await api.post('/finance/parameter-sets', {}).expect(403);
      await api
        .post(`/finance/parameter-sets/${fixture.parameters.id}/activate`, {})
        .expect(403);
    }
    for (const role of [Role.SALES_HEAD, Role.PERFORMER, Role.ADMIN])
      await (
        await salesActor(t, [role])
      ).api
        .get('/finance/parameter-sets')
        .expect(403);
    await ops.post('/finance/parameter-sets', {}).expect(403);
    await ops.post('/finance/accruals', {}).expect(404);
  });
  it('делегирует запись и активацию профиля отдельно и отзывает доступ по действующей сессии', async () => {
    const ceo = (await salesActor(t, [Role.CEO])).api;
    const roleFor = (level: 'WRITE' | 'ACTIVATE') =>
      createRole(ceo, {
        grants: [{ resource: 'finance_parameters', level, scope: 'ALL' }],
      });
    const writeRole = await roleFor('WRITE');
    const { api: editor } = await loginWithRole(t, writeRole.id);
    const activateRole = await roleFor('ACTIVATE');
    const { api: approver } = await loginWithRole(t, activateRole.id);
    const route = '/finance/parameter-sets';
    const reason = 'Согласованный план тестового периода';
    const body = {
      name: 'План на февраль',
      effectiveFrom: '2027-02-01',
      plannedProjectsCount: 2,
      avgAgencyCheck: '250000.00',
      taxRate: '0.03',
      monthlyAdminExpenses: '100000.00',
      reason,
    };
    const first = dataOf<{ id: string }>(
      await editor.post(route, body).expect(201),
    );
    const second = dataOf<{ id: string }>(
      await editor.post(route, body).expect(201),
    );
    await editor.get(`${route}/${first.id}`).expect(200);
    await editor.post(`${route}/${first.id}/activate`, { reason }).expect(403);
    await editor.get('/finance/accruals').expect(403);

    const results = await Promise.all(
      [first, second].map(({ id }) =>
        approver.post(`${route}/${id}/activate`, { reason }),
      ),
    );
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const active = dataOf<{ id: string; plannedRevenue: string }>(
      await approver.get(`${route}/on-date?date=2027-02-01`).expect(200),
    );
    expect([first.id, second.id]).toContain(active.id);
    expect(active.plannedRevenue).toBe('500000.00');

    await ceo
      .patch(`/roles/${activateRole.id}`, {
        version: activateRole.version,
        grants: [],
        reason,
      })
      .expect(200);
    await approver.get(`${route}/${active.id}`).expect(403);
    await approver.get(`${route}/${active.id}/history`).expect(403);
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
