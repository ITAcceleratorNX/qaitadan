import { randomUUID } from 'node:crypto';
import { PayrollRefresher } from '../../src/modules/finance/application/production-payroll/payroll-refresher';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import {
  type StatementStand,
  type StatementView,
  secondProduction,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';

const JANUARY = '2027-01-01';

/** ТЗ 3.3 §3 и ADR-37 п. 4–5: утверждение закрепляет начисления и закрывает месяц направления. */
describe('Ведомость Production: утверждение (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let adjuster: ApiClient;
  let statement: StatementView;
  let project: Awaited<ReturnType<StatementStand['project']>>;
  let worker: Awaited<ReturnType<StatementStand['person']>>;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await statementStand(t);
    adjuster = await s.adjuster();
    [project, worker] = [await s.project(), await s.person()];
    await s.term(worker, {
      scheme: 'PER_UNIT',
      unitRate: '5000.00',
      workUnitId: s.unit.id,
    });
    await s.join(project, worker, '12');
    await s.accept(project, worker, '2');
    const rated = await s.person();
    await s.term(rated, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '70000.00',
    });
    await s.join(project, rated);
    statement = await s.compose();
  });
  afterAll(async () => {
    await t.close();
  });

  const registry = async () =>
    (
      await t.prisma.accrual.findMany({ orderBy: { idempotencyKey: 'asc' } })
    ).map((row) => ({
      id: row.id,
      kind: row.kind,
      status: row.status,
      amount: row.amountKzt?.toFixed(2),
      statementId: row.statementId,
      approvedById: row.approvedById,
      hasBasis: row.basisConfirmedAt !== null,
    }));

  it('два одновременных утверждения: одно решение, каждое начисление закреплено один раз', async () => {
    const { id } = statement;
    await s.move(id, 'submit');
    const { version } = await s.read<StatementView>(id);
    const responses = await Promise.all([
      s.decide(id, 'approve', { version }),
      s.decide(id, 'approve', { version }),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const events = await s.events(id);
    expect(events.filter(({ action }) => action === 'APPROVED')).toHaveLength(
      1,
    );
    const view = await s.read<StatementView>(id);
    expect(view).toMatchObject({
      status: 'APPROVED',
      totals: statement.totals,
      blockers: [],
      isCurrent: true,
    });
    expect(view.approvedByName).toBeTruthy();
    const approvedById = s.approver.session.user.id;
    const own = { status: 'APPROVED', statementId: id, approvedById };
    // Право утвердить ведомость включает подтверждение оснований ставок
    expect(await registry()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'SALARY',
          amount: '100000.00',
          ...own,
        }),
        expect.objectContaining({
          kind: 'PER_UNIT',
          amount: '10000.00',
          ...own,
        }),
        expect.objectContaining({
          kind: 'PROJECT_RATE',
          amount: '70000.00',
          hasBasis: true,
          ...own,
        }),
      ]),
    );
  });

  it('утверждённый месяц не пересчитать, не собрать заново и не исправить поправкой', async () => {
    const before = await registry();
    const code = 'PAYROLL_STATEMENT_LOCKED';
    expect(errorOf(await s.request()).code).toBe(code);
    expect(errorOf(await s.request({}, s.ops)).code).toBe(code);
    const calculation = await s.financier.api.post(
      '/finance/production-payroll/runs',
      {
        directionId: s.directionId,
        month: DECEMBER,
        expectedVersion: (await s.active())?.versionNo ?? null,
        idempotencyKey: randomUUID(),
      },
    );
    expect(errorOf(calculation).code).toBe(code);
    const adjust = (body: object) =>
      adjuster.post('/finance/production-payroll/adjustments', {
        directionId: s.directionId,
        month: DECEMBER,
        employeeId: worker.employee.id,
        accrualId: null,
        amount: '1000.00',
        reason: 'Доплата',
        idempotencyKey: randomUUID(),
        ...body,
      });
    expect(errorOf(await adjust({})).code).toBe(code);
    const piece = before.find(({ kind }) => kind === 'PER_UNIT');
    expect(errorOf(await adjust({ accrualId: piece?.id })).code).toBe(code);
    const salary = await s.ops.put(
      `/finance/production-payroll/salaries/${project.owner.employee.id}/${DECEMBER}`,
      { expectedVersion: null, amount: '90000.00', reason: 'Неполный месяц' },
    );
    expect(errorOf(salary).code).toBe(code);
    expect(await registry()).toEqual(before);
    // Следующий месяц открыт: поправка к утверждённой строке попадает в него
    expect(
      (await adjust({ accrualId: piece?.id, month: JANUARY })).status,
    ).toBe(201);
  });

  it('работу после утверждения принимают как обычно: сумма ведомости прежняя, видно расхождение', async () => {
    const before = await registry();
    await s.accept(project, worker, '1');
    expect(await registry()).toEqual(before);
    await t.app.get(PayrollRefresher).drain();
    expect(await registry()).toEqual(before);
    const late = (
      await s.runLines((await s.active())?.id ?? '', worker)
    ).filter(({ diverges }) => diverges);
    expect(late).toMatchObject([
      { amount: '0.00', calculatedAmount: '5000.00', isProtected: true },
    ]);
    expect((await s.read<StatementView>(statement.id)).totals).toEqual(
      statement.totals,
    );
  });

  it('месяц с ведомостью нельзя подтвердить на всю компанию, остальных — рассчитать можно', async () => {
    const before = await registry();
    const months = `/finance/accrual-periods/${DECEMBER}`;
    const { api } = s.approver;
    await api.post(`${months}/calculate`).expect(200);
    expect(await registry()).toEqual(before);
    const { version } = await t.prisma.accrualPeriod.findUniqueOrThrow({
      where: { month: new Date(DECEMBER) },
    });
    const confirm = await api.post(`${months}/confirm`, { version });
    expect(confirm.status).toBe(409);
    expect(errorOf(confirm).code).toBe('ACCRUAL_PERIOD_HAS_STATEMENT');
  });

  it('оклад, который учла одна ведомость, вторая показывает отдельно и не считает', async () => {
    const other = await secondProduction(t);
    const { employee } = project.owner;
    await t.prisma.employeeDirection.create({
      data: { employeeId: employee.id, directionId: other.id },
    });
    const body = {
      directionId: other.id,
      month: DECEMBER,
      idempotencyKey: randomUUID(),
    };
    const run = dataOf<{ id: string }>(
      await s.financier.api
        .post('/finance/production-payroll/runs', {
          ...body,
          expectedVersion: null,
        })
        .expect(201),
    );
    const { id, totals } = dataOf<StatementView>(
      await s.financier.api
        .post('/finance/production-payroll/statements', {
          ...body,
          runId: run.id,
          expectedRevision: null,
        })
        .expect(201),
    );
    expect(totals).toMatchObject({
      employees: { payable: '0.00' },
      separateCount: 1,
      // Направление не выбрано, но оклад уже утверждён: решать нечего
      undecidedCount: 0,
    });
    await s.move(id, 'submit', 'approve');
    const [salary] = await t.prisma.accrual.findMany({
      where: { employeeId: employee.id, kind: 'SALARY' },
    });
    expect(salary?.statementId).toBe(statement.id);
  });
});
