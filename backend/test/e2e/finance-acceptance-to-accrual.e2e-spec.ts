import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import {
  type ApiClient,
  clientFor,
  dataOf,
  errorOf,
  postLogin,
  sessionOf,
} from '../support/http';
import { TEST_PASSWORD } from '../support/factories';
import { salesActor } from '../support/sales';
import { createPaymentTerm } from '../support/factories';
import { createRole, loginWithRole } from '../support/role-settings';
import {
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import type { AcceptanceView, WorkTaskView } from '../support/work';

/** Месяцы только этого файла: база общая для всех e2e-тестов. */
const MONTH = '2028-10-01';
const MONTH_DATE = new Date(MONTH);
const NEXT_MONTH = '2028-11-01';
const PERIODS = '/finance/accrual-periods';

type Actor = Awaited<ReturnType<typeof projectActor>>;
interface PeriodView {
  status: string;
  version: number;
}
interface AccrualView {
  id: string;
  employeeId: string;
  kind: string;
  status: string;
  accrualMonth: string;
  amount: string | null;
  version: number;
  adjustsAccrualId?: string | null;
  adjustments?: { id: string; amount: string; status: string }[];
  adjustedAmount?: string | null;
  calculation?: unknown;
}
interface Page<T> {
  items: T[];
}

/**
 * Сквозной сценарий ТЗ финансов §8 (ADR-29): постановка → сдача → доработка (начисления
 * нет) → сдача → приёмка (сдельная строка на ролик) → повтор приёмки (без дубля) → расчёт
 * месяца → подтверждение основания ставки → подтверждение → закрытие → корректировка в
 * следующем месяце. Исполнитель видит только свои начисления и не видит маржу.
 */
describe('Финансы: от приёмки задачи до закрытого месяца', () => {
  // Работа идёт в октябре, расчёт — в ноябре
  const clock = new SettableClock(new Date('2028-10-01T04:00:00Z'));
  let t: TestApp;
  let ops: ApiClient;
  let finance: ApiClient;
  let financeRoleId: string;
  let lead: Actor;
  let editor: Actor;
  let manager: Actor;
  let project: Awaited<ReturnType<typeof signedProject>>['project'];
  let task: WorkTaskView;
  let acceptance: AcceptanceView;

  beforeAll(async () => {
    t = await createTestApp({ clock });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    const ceo = (await salesActor(t, [Role.CEO])).api;
    const allowed = (resource: string) => ({
      resource,
      level: 'ALLOWED',
      scope: 'ALL',
    });
    // Расчёт, подтверждение, закрытие и корректировки по умолчанию не выдаются никому
    financeRoleId = (
      await createRole(ceo, {
        grants: [
          { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
          allowed('accrual_calculation'),
          allowed('accrual_approval'),
          allowed('accrual_period_close'),
          allowed('accrual_adjustments'),
        ],
      })
    ).id;

    const reels = await t.prisma.workUnit.create({
      data: {
        code: 'E2E_FLOW_REEL',
        name: 'Ролик (сквозной сценарий)',
        quantityPrecision: 0,
        tracksDuration: true,
      },
    });
    lead = await projectActor(t, Role.OPERATIONS_MARKETER);
    editor = await projectActor(t, Role.PERFORMER);
    manager = await projectActor(t, Role.PERFORMER);
    await createPaymentTerm(t.prisma, editor.employee.id, {
      scheme: 'PER_UNIT',
      fixedAmount: null,
      workUnitId: reels.id,
      tierBasis: 'ITEM_DURATION',
      tiers: {
        create: [
          { fromVolume: '1', toVolume: '45', rate: '3500' },
          { fromVolume: '45', toVolume: '60', toInclusive: true, rate: '5500' },
          {
            fromVolume: '60',
            toVolume: null,
            fromInclusive: false,
            rate: '7500',
          },
        ],
      },
    });
    await createPaymentTerm(t.prisma, manager.employee.id, {
      scheme: 'PER_PROJECT',
      fixedAmount: null,
      perProjectAmount: '70000.00',
    });

    ({ project } = await signedProject(t, ops, accountant, {
      responsibleUserId: lead.user.id,
      scope: [{ name: 'Reels', workUnitId: reels.id, volume: '10' }],
    }));
    // Договорный период — весь октябрь: проектная ставка за полный месяц
    await t.prisma.projectPeriod.updateMany({
      where: { projectId: project.id },
      data: {
        startsOn: MONTH_DATE,
        endsOn: new Date('2028-10-31'),
        prolongationDueOn: new Date('2028-10-21'),
      },
    });
    await assignProject(ops, project.id, lead);
    for (const actor of [editor, manager]) {
      const current = dataOf<{ version: number }>(
        await ops.get(`/projects/${project.id}`).expect(200),
      );
      await ops
        .post(`/projects/${project.id}/assignments`, {
          version: current.version,
          employeeId: actor.employee.id,
          projectRoleId: actor.projectRole.id,
          validFrom: MONTH,
        })
        .expect(201);
    }
    const assignment = await t.prisma.projectAssignment.findFirstOrThrow({
      where: { projectId: project.id, employeeId: editor.employee.id },
    });
    const item = project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    expect(
      (await allocate(ops, project.id, item.id, assignment.id, '3')).status,
    ).toBe(200);
    task = dataOf<WorkTaskView>(
      await lead.api
        .post('/tasks', {
          title: 'Смонтировать ролики для запуска',
          projectId: project.id,
          projectPeriodId: project.latestPeriod.id,
          scopeItemId: item.id,
          assigneeEmployeeId: editor.employee.id,
          plannedVolume: '3',
        })
        .expect(201),
    );
  });
  afterAll(async () => {
    await t.close();
  });

  const accrualsOf = (actor: Actor) =>
    t.prisma.accrual.findMany({
      where: { employeeId: actor.employee.id, accrualMonth: MONTH_DATE },
      orderBy: { unitNo: 'asc' },
    });
  const submit = (version: number, durations: number[]) =>
    editor.api
      .post(`/tasks/${task.id}/submit`, {
        version,
        result: 'Ролики готовы',
        links: ['https://drive.example/reels'],
        quantity: String(durations.length),
        items: durations.map((durationSeconds) => ({ durationSeconds })),
      })
      .expect(200);
  const period = async () =>
    dataOf<PeriodView>(await finance.get(`${PERIODS}/${MONTH}`).expect(200));

  it('сдача и доработка не начисляют; приёмка — 16 500 ₸ по ролику в строке, повтор без дубля', async () => {
    const started = dataOf<WorkTaskView>(
      await editor.api
        .post(`/tasks/${task.id}/start`, { version: task.version })
        .expect(200),
    );
    const first = dataOf<WorkTaskView>(await submit(started.version, [30, 50]));
    const rework = dataOf<WorkTaskView>(
      await lead.api
        .post(`/tasks/${task.id}/rework`, {
          version: first.version,
          comment: 'Нужен третий ролик',
        })
        .expect(200),
    );
    expect(await accrualsOf(editor)).toHaveLength(0);

    const second = dataOf<WorkTaskView>(
      await submit(rework.version, [30, 50, 75]),
    );
    acceptance = dataOf<AcceptanceView>(
      await lead.api
        .post(`/tasks/${task.id}/accept`, { version: second.version })
        .expect(200),
    );
    const repeat = dataOf<AcceptanceView>(
      await lead.api
        .post(`/tasks/${task.id}/accept`, { version: second.version })
        .expect(200),
    );
    expect(repeat.id).toBe(acceptance.id);
    const rows = await accrualsOf(editor);
    expect(
      rows.map((row) => [
        row.kind,
        row.status,
        row.taskAcceptanceId,
        row.amount?.toFixed(2),
      ]),
    ).toEqual([
      ['PER_UNIT', 'DRAFT', acceptance.id, '3500.00'],
      ['PER_UNIT', 'DRAFT', acceptance.id, '5500.00'],
      ['PER_UNIT', 'DRAFT', acceptance.id, '7500.00'],
    ]);
  });

  it('расчёт месяца после его окончания: ставка 70 000, сдельные строки не дублируются', async () => {
    // Месяц спустя прежние сессии истекли: участники входят заново
    clock.set('2028-11-02T04:00:00Z');
    finance = (await loginWithRole(t, financeRoleId)).api;
    const login = await postLogin(
      t.server,
      editor.user.email,
      TEST_PASSWORD,
    ).expect(200);
    editor = {
      ...editor,
      api: clientFor(t.server, sessionOf(login, editor.user)),
    };
    await finance.post(`${PERIODS}/${MONTH}/calculate`).expect(200);
    // Строки других участников общей базы в этот сценарий не входят
    await t.prisma.accrual.updateMany({
      where: {
        accrualMonth: MONTH_DATE,
        employeeId: { notIn: [editor.employee.id, manager.employee.id] },
        status: { in: ['DRAFT', 'NEEDS_REVIEW'] },
      },
      data: { status: 'CANCELLED' },
    });
    const [rate] = await accrualsOf(manager);
    expect(rate).toMatchObject({ kind: 'PROJECT_RATE', status: 'DRAFT' });
    expect(rate?.amount?.toFixed(2)).toBe('70000.00');
    expect(await accrualsOf(editor)).toHaveLength(3);
  });

  it('подтверждение требует основания ставки; затем месяц подтверждается и закрывается', async () => {
    expect(
      errorOf(
        await finance
          .post(`${PERIODS}/${MONTH}/confirm`, {
            version: (await period()).version,
          })
          .expect(409),
      ).code,
    ).toBe('ACCRUAL_BASIS_NOT_CONFIRMED');
    const [rate] = await accrualsOf(manager);
    if (!rate) throw new Error('No project rate');
    await finance
      .post(`/finance/accruals/${rate.id}/confirm-basis`, {
        version: rate.version,
        comment: 'Участие за октябрь подтверждено',
      })
      .expect(200);
    await finance
      .post(`${PERIODS}/${MONTH}/confirm`, {
        version: (await period()).version,
      })
      .expect(200);
    const statuses = [
      ...(await accrualsOf(editor)),
      ...(await accrualsOf(manager)),
    ].map((row) => row.status);
    expect(new Set(statuses)).toEqual(new Set(['APPROVED']));

    const closed = dataOf<PeriodView>(
      await finance
        .post(`${PERIODS}/${MONTH}/close`, {
          version: (await period()).version,
        })
        .expect(200),
    );
    expect(closed.status).toBe('CLOSED');
  });

  it('корректировка закрытого месяца — черновик ноября, исходная строка неизменна', async () => {
    const piece = (await accrualsOf(editor)).at(-1);
    if (!piece) throw new Error('No piece accrual');
    // Ответ — исходная строка: она не меняется, корректировка — черновик ноября
    const detail = dataOf<AccrualView>(
      await finance
        .post(`/finance/accruals/${piece.id}/adjustments`, {
          amount: '-4000.00',
          reason: 'Третий ролик принят как короткий',
        })
        .expect(201),
    );
    expect(detail).toMatchObject({
      id: piece.id,
      status: 'APPROVED',
      accrualMonth: MONTH,
      amount: '7500.00',
      adjustedAmount: '3500.00',
    });
    const [line] = detail.adjustments ?? [];
    expect(line).toMatchObject({ amount: '-4000.00', status: 'DRAFT' });
    expect(
      await t.prisma.accrual.findUniqueOrThrow({ where: { id: line?.id } }),
    ).toMatchObject({
      kind: 'ADJUSTMENT',
      adjustsAccrualId: piece.id,
      accrualMonth: new Date(NEXT_MONTH),
    });
    expect((await period()).status).toBe('CLOSED');
  });

  it('исполнитель видит только свои начисления: без оснований, чужих ставок и маржи', async () => {
    const own = dataOf<Page<AccrualView>>(
      await editor.api
        .get(`/finance/accruals?accrualMonth=${MONTH}`)
        .expect(200),
    );
    expect(own.items.map((row) => row.employeeId)).toEqual(
      Array.from({ length: 3 }, () => editor.employee.id),
    );
    const [piece] = await accrualsOf(editor);
    const [rate] = await accrualsOf(manager);
    if (!piece || !rate) throw new Error('No accruals');
    const detail = dataOf<AccrualView>(
      await editor.api.get(`/finance/accruals/${piece.id}`).expect(200),
    );
    expect(detail.calculation).toBeUndefined();
    await editor.api.get(`/finance/accruals/${rate.id}`).expect(404);
    // Чужая карточка: область SELF отбирает только свои строки — список пуст
    expect(
      dataOf<Page<unknown>>(
        await editor.api
          .get(`/employees/${manager.employee.id}/accruals`)
          .expect(200),
      ).items,
    ).toEqual([]);
    await editor.api.get('/finance/project-economics').expect(403);
    await editor.api.get('/finance/accrual-summary').expect(200);
  });
});
