import { randomUUID } from 'node:crypto';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf } from '../support/http';
import {
  NOVEMBER,
  type PageView,
  STATEMENTS,
  type StatementStand,
  type StatementView,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';
import { downloadXlsx, tableOf } from '../support/xlsx';

interface PartView {
  readonly key: string;
  readonly statementId: string;
  readonly workMonth: string;
  readonly amount: string;
  readonly confirmation: string;
  readonly accrualId: string | null;
  readonly carriedFrom: string | null;
}
const SHEETS = ['Свод', 'Начисления', 'Переносы', 'Партнёры'];

/** ТЗ 3.3 §6–7: файл версии и строки для этапов 3.4–3.5. */
describe('Ведомость Production: выгрузка и данные для экономики (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let exporter: ApiClient;
  let carried: Awaited<ReturnType<StatementStand['twoMonthRate']>>;
  let employee: Awaited<ReturnType<StatementStand['person']>>;
  let partner: Awaited<ReturnType<StatementStand['person']>>;
  let november: StatementView;
  let december: StatementView;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await statementStand(t);
    exporter = (await s.decider('accrual_export')).api;
    await s.confirmCalendar();
    carried = await s.twoMonthRate();

    // Оклад 300 000 и ставки 70 000 и 50 000 ₸
    employee = await s.person();
    await s.term(employee, { scheme: 'FIXED', fixedAmount: '300000.00' });
    for (const perProjectAmount of ['70000.00', '50000.00']) {
      const { id } = await s.join(await s.project(), employee);
      await s.agree(employee, id, { perProjectAmount, rateBasis: 'MONTH' });
    }
    // Партнёр: 9 роликов по 5 000 ₸ и поправка −5 000 ₸
    partner = await s.person();
    await s.term(partner, {
      scheme: 'PER_UNIT',
      unitRate: '5000.00',
      workUnitId: s.unit.id,
    });
    const project = await s.project();
    await s.join(project, partner, '12');
    await s.accept(project, partner, '9');
    await t.prisma.employee.update({
      where: { id: partner.employee.id },
      data: { category: 'FREELANCER', userId: null },
    });
    await s.calculate();
    const pieces = await t.prisma.accrual.findFirstOrThrow({
      where: { employeeId: partner.employee.id },
    });
    await (
      await s.adjuster()
    )
      .post('/finance/production-payroll/adjustments', {
        directionId: s.directionId,
        month: DECEMBER,
        employeeId: partner.employee.id,
        accrualId: pieces.id,
        amount: '-5000.00',
        reason: 'Исправление цвета',
        idempotencyKey: randomUUID(),
      })
      .expect(201);

    november = await s.compose(NOVEMBER);
    december = await s.compose();
  });
  afterAll(async () => {
    await t.close();
  });

  const file = (id: string, query = '') =>
    downloadXlsx(exporter, `${STATEMENTS}/${id}/export${query}`);
  const parts = async (query: Record<string, string> = {}) =>
    dataOf<PageView<PartView>>(
      await s.financier.api
        .get(
          `/finance/production-payroll/parts?${new URLSearchParams({
            directionId: s.directionId,
            limit: '100',
            ...query,
          }).toString()}`,
        )
        .expect(200),
    ).items;

  it('черновик: «Предварительно», суммы сходятся с ведомостью, партнёры — отдельным листом', async () => {
    const { sheets, fileName } = await file(december.id);
    expect(fileName).toMatch(/^payroll_\w+_2026-12_v1_preliminary\.xlsx$/);
    expect([...sheets.keys()]).toEqual(SHEETS);
    for (const rows of sheets.values()) {
      expect(rows[0]?.[0]).toMatch(/декабрь 2026/);
      expect(rows[1]?.[0]).toMatch(/^Предварительно: черновик · версия 1 от/);
    }
    const { employees, partners } = december.totals;

    const summary = tableOf(sheets.get('Свод') ?? [], 'Сотрудник');
    expect(
      summary.filter((row) => row['ID сотрудника'] === employee.employee.id),
    ).toEqual([
      expect.objectContaining({
        'Оклад, ₸': 300000,
        'Ставки за проекты, ₸': 120000,
        'К выплате, ₸': 420000,
      }),
    ]);
    expect(summary.at(-1)).toMatchObject({
      'К выплате, ₸': Number(employees.payable),
      'Входящий остаток, ₸': 36000,
      'Будущий остаток, ₸': 0,
    });
    expect(summary).toHaveLength(employees.recipientCount + 1);

    const accruals = tableOf(sheets.get('Начисления') ?? [], 'Получатель');
    expect(accruals.at(-1)?.['К выплате, ₸']).toBe(Number(employees.payable));

    const outside = tableOf(sheets.get('Партнёры') ?? [], 'Получатель');
    expect(outside.map((row) => row['К выплате, ₸'])).toEqual(
      expect.arrayContaining([45000, -5000, 40000]),
    );
    expect(outside.at(-1)?.['К выплате, ₸']).toBe(Number(partners.payable));
    expect(outside).toContainEqual(
      expect.objectContaining({ Пояснение: 'Исправление цвета' }),
    );
  });

  it('закрытый месяц: окончательный файл, повтор после поздней доплаты совпадает', async () => {
    const before = await file(november.id);
    const upcoming = tableOf(before.sheets.get('Переносы') ?? [], 'Остаток');
    expect(upcoming).toEqual([
      expect.objectContaining({
        Остаток: 'Будущий остаток',
        Состояние: 'Передаст закрытие: сумма закреплена',
        'ID получателя': carried.worker.employee.id,
        'Сумма, ₸': 36000,
      }),
    ]);

    await s.move(november.id, 'submit', 'approve', 'close');
    const closed = await file(november.id);
    expect(closed.fileName).toMatch(/_2026-11_v1_final\.xlsx$/);
    expect(closed.sheets.get('Свод')?.[1]?.[0]).toMatch(
      /^Окончательно: закрыта /,
    );
    expect(
      tableOf(closed.sheets.get('Переносы') ?? [], 'Остаток'),
    ).toMatchObject([{ Состояние: 'Передан: сумма закреплена' }]);
    const source = await t.prisma.accrual.findFirstOrThrow({
      where: {
        employeeId: carried.worker.employee.id,
        accrualMonth: new Date(NOVEMBER),
      },
    });
    await (
      await s.adjuster()
    )
      .post('/finance/production-payroll/adjustments', {
        directionId: s.directionId,
        month: DECEMBER,
        employeeId: carried.worker.employee.id,
        accrualId: source.id,
        amount: '5000.00',
        reason: 'Недоплата за ноябрь',
        idempotencyKey: randomUUID(),
      })
      .expect(201);
    december = await s.compose();
    expect(await file(november.id)).toEqual(closed);
    // Прежняя версия декабря остаётся доступной, но окончательной не станет
    const old = await file(december.id, '?revision=1');
    expect(old.sheets.get('Свод')?.[1]?.[0]).toMatch(
      /^Предварительно: есть более новая версия · версия 1 /,
    );
    const incoming = tableOf(
      (await file(december.id)).sheets.get('Переносы') ?? [],
      'Остаток',
    );
    expect(incoming).toMatchObject([
      { Остаток: 'Входящий остаток', 'Сумма, ₸': 36000 },
    ]);
  });

  it('для экономики перенос — тот же расход: каждое основание один раз', async () => {
    const own = await parts({ projectId: carried.project.id });
    expect(new Set(own.map(({ key }) => key)).size).toBe(own.length);
    const rates = own.filter(({ key }) => key.startsWith('project:'));
    expect(rates).toEqual([
      expect.objectContaining({
        statementId: november.id,
        workMonth: NOVEMBER,
        amount: '54000.00',
        confirmation: 'CONFIRMED',
        carriedFrom: null,
      }),
      expect.objectContaining({
        statementId: december.id,
        workMonth: DECEMBER,
        amount: '36000.00',
        confirmation: 'PRELIMINARY',
        carriedFrom: NOVEMBER,
      }),
    ]);
    expect(rates.every(({ accrualId }) => accrualId !== null)).toBe(true);
    // Поздняя доплата относится к месяцу работы
    expect(
      own.filter(({ key }) => key.startsWith('adjustment:')),
    ).toMatchObject([{ workMonth: NOVEMBER, amount: '5000.00' }]);
    expect(
      (await parts({ confirmation: 'CONFIRMED' })).every(
        ({ statementId }) => statementId === november.id,
      ),
    ).toBe(true);
    expect(
      (await parts({ workMonth: DECEMBER })).map(({ workMonth }) => workMonth),
    ).not.toContain(NOVEMBER);
  });

  it('права проверяются при каждом скачивании: чужая роль, чужой ID, отозванная роль', async () => {
    const path = `${STATEMENTS}/${november.id}/export`;
    await s.financier.api.get(path).expect(403);
    await exporter.get(`${STATEMENTS}/${randomUUID()}/export`).expect(404);
    await exporter.get(`${path}?revision=9`).expect(404);
    const revoked = await s.decider('accrual_export');
    await revoked.api.get(path).expect(200);
    await t.prisma.userRole.deleteMany({
      where: { userId: revoked.session.user.id },
    });
    await revoked.api.get(path).expect(403);
  });
});
