import { randomUUID } from 'node:crypto';
import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { tableContents } from '../support/db-contents';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import {
  type PayrollStand,
  DECEMBER,
  payrollStand,
} from '../support/production-payroll';
import {
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import { salesActor } from '../support/sales';
import type { WorkTaskView } from '../support/work';

type Actor = Awaited<ReturnType<PayrollStand['person']>>;
type Project = Awaited<ReturnType<PayrollStand['project']>>;

const JANUARY = '2027-01-01';

/** Контрольные сценарии ТЗ Production 3.2 §8, которым нужен весь путь через API. */
describe('Самопроверка расчёта Production (e2e)', () => {
  let t: TestApp;
  let s: PayrollStand;
  let ceo: ApiClient;
  beforeAll(async () => {
    t = await createTestApp({
      clock: new SettableClock(new Date('2026-12-01T05:00:00Z')),
    });
    s = await payrollStand(t);
    ceo = (await salesActor(t, [Role.CEO])).api;
  });
  afterAll(async () => {
    await t.close();
  });

  const accrualsOf = async ({ employee }: Actor) =>
    (
      await t.prisma.accrual.findMany({
        where: { employeeId: employee.id, status: { not: 'CANCELLED' } },
        orderBy: { idempotencyKey: 'asc' },
      })
    ).map(({ id, amount }) => [id, amount?.toFixed(2) ?? null]);
  /** Условия именно этого назначения, выбранные в команде проекта. */
  const agree = async (worker: Actor, assignmentId: string, fields: object) => {
    const paymentTermId = await s.term(worker, {
      scheme: 'PER_PROJECT',
      assignmentId,
      ...fields,
    });
    const { version, validFrom } =
      await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { id: assignmentId },
      });
    await s.ops
      .put(`/project-assignments/${assignmentId}/payment-term`, {
        version,
        paymentTermId,
        validFrom: validFrom.toISOString().slice(0, 10),
        reason: 'Согласовано',
      })
      .expect(200);
  };

  describe('Тариф и повторная приёмка', () => {
    let project: Project;
    let reels: string;
    beforeAll(async () => {
      const unit = await t.prisma.workUnit.create({
        data: {
          code: 'SCENARIO_REEL',
          name: 'Ролик (самопроверка)',
          quantityPrecision: 0,
          tracksDuration: true,
        },
      });
      reels = unit.id;
      project = await s.project({ workUnitId: reels });
    });

    /** Учебный тариф ТЗ §5; `second` — с какой длительности начинается второй диапазон. */
    const editor = async (second: { from: string; inclusive: boolean }) => {
      const worker = await s.person();
      const range = { fromInclusive: true, toInclusive: false };
      await s.term(worker, {
        scheme: 'PER_UNIT',
        workUnitId: reels,
        tierBasis: 'ITEM_DURATION',
        tiers: [
          { ...range, fromVolume: '1', toVolume: '45', rate: '3500' },
          {
            fromVolume: second.from,
            toVolume: '60',
            fromInclusive: second.inclusive,
            toInclusive: true,
            rate: '5500',
          },
          {
            ...range,
            fromVolume: '60',
            toVolume: null,
            fromInclusive: false,
            rate: '7500',
          },
        ],
      });
      await s.join(project, worker, '4');
      return worker;
    };
    const create = async (worker: Actor) =>
      dataOf<WorkTaskView>(
        await project.owner.api
          .post('/tasks', {
            title: 'Монтаж',
            projectId: project.id,
            projectPeriodId: project.period.id,
            scopeItemId: project.item.id,
            assigneeEmployeeId: worker.employee.id,
            plannedVolume: '4',
          })
          .expect(201),
      );
    const submit = async (worker: Actor, id: string) => {
      const step = async (path: string, body: object = {}) => {
        const { version } = await t.prisma.task.findUniqueOrThrow({
          where: { id },
        });
        return dataOf<WorkTaskView>(
          await worker.api
            .post(`/tasks/${id}/${path}`, { version, ...body })
            .expect(200),
        );
      };
      await step('start');
      return step('submit', {
        result: 'Ролики готовы',
        links: ['https://drive.example/reels'],
        quantity: '4',
        items: [44, 45, 60, 61].map((durationSeconds) => ({ durationSeconds })),
      });
    };

    it('44, 45, 60 и 61 с — 22 000 ₸; сдача, возврат и повтор строк не создают', async () => {
      const worker = await editor({ from: '45', inclusive: true });
      const { id } = await create(worker);
      const first = await submit(worker, id);
      expect(await s.lines((await s.calculate()).id, worker)).toEqual([]);

      await project.owner.api
        .post(`/tasks/${id}/rework`, {
          version: first.version,
          comment: 'Поправить звук',
        })
        .expect(200);
      expect(await s.lines((await s.calculate()).id, worker)).toEqual([]);

      const { version } = await submit(worker, id);
      const accept = async () =>
        dataOf<{ id: string }>(
          await project.owner.api
            .post(`/tasks/${id}/accept`, { version })
            .expect(200),
        ).id;
      const acceptanceId = await accept();
      const run = await s.calculate();
      const amounts = (await s.lines(run.id, worker)).map((line) => [
        line.state,
        line.amount,
      ]);
      expect(amounts).toEqual([
        ['CALCULATED', '3500.00'],
        ['CALCULATED', '5500.00'],
        ['CALCULATED', '5500.00'],
        ['CALCULATED', '7500.00'],
      ]);
      const registry = await accrualsOf(worker);
      expect(registry).toHaveLength(4);

      // Повтор события: та же приёмка, и повторный расчёт ничего не добавил
      expect(await accept()).toBe(acceptanceId);
      expect((await s.calculate()).versionNo).toBe(run.versionNo);
      expect(await accrualsOf(worker)).toEqual(registry);
    });

    it('45 с не попали ни в один диапазон: 16 500 ₸ и причина по четвёртому', async () => {
      const worker = await editor({ from: '45', inclusive: false });
      const { version, id } = await submit(worker, (await create(worker)).id);
      await project.owner.api
        .post(`/tasks/${id}/accept`, { version })
        .expect(200);
      const lines = await s.lines((await s.calculate()).id, worker);
      expect(lines.map(({ amount }) => amount)).toEqual([
        '3500.00',
        null,
        '5500.00',
        '7500.00',
      ]);
      expect(lines[1]).toMatchObject({
        state: 'NEEDS_CLARIFICATION',
        gaps: ['TIER_MISSING'],
      });
    });
  });

  describe('Календарь и переход месяца', () => {
    /** Участие с 18 декабря: после трёх выходных в начале месяца это 10 рабочих дней из 20. */
    const joinLate = async (project: Project, worker: Actor) => {
      const { version } = await t.prisma.project.findUniqueOrThrow({
        where: { id: project.id },
      });
      return dataOf<{ id: string }>(
        await s.ops
          .post(`/projects/${project.id}/assignments`, {
            version,
            employeeId: worker.employee.id,
            projectRoleId: worker.projectRole.id,
            validFrom: '2026-12-18',
          })
          .expect(201),
      );
    };
    beforeAll(async () => {
      for (const day of ['02', '03', '04'])
        await ceo
          .put(`/finance/calendar/days/2026-12-${day}`, {
            isWorking: false,
            name: 'Перенос',
          })
          .expect(200);
      await ceo
        .post(`/finance/calendar/months/${DECEMBER}/confirm`)
        .expect(200);
    });

    it('ставка за месяц: 10 рабочих дней из 20 — 35 000 ₸ из 70 000 ₸', async () => {
      const [project, worker] = [await s.project(), await s.person()];
      const { id } = await joinLate(project, worker);
      await agree(worker, id, {
        perProjectAmount: '70000.00',
        rateBasis: 'MONTH',
        validFrom: '2026-12-18',
      });
      expect(await s.lines((await s.calculate()).id, worker)).toEqual([
        expect.objectContaining({ gaps: [], amount: '35000.00' }),
      ]);
    });

    it('90 000 ₸ за период на два месяца: части в сумме дают ровно ставку, повтор не добавляет', async () => {
      const [project, worker] = [await s.project(), await s.person()];
      await s.movePeriod(project, '2026-12-18', '2027-01-17');
      const { id } = await joinLate(project, worker);
      await agree(worker, id, {
        perProjectAmount: '90000.00',
        rateBasis: 'CONTRACT_PERIOD',
        validFrom: '2026-12-18',
      });
      await s.calculate();
      const january = await s.calculate({ month: JANUARY });
      // 10 и 11 дней по будням; копейки округления — в последней части
      const parts = await accrualsOf(worker);
      expect(parts.map(([, amount]) => amount)).toEqual([
        '42857.14',
        '47142.86',
      ]);
      expect((await s.calculate({ month: JANUARY })).versionNo).toBe(
        january.versionNo,
      );
      expect(await accrualsOf(worker)).toEqual(parts);
    });
  });

  it.each([
    ['CAP_AT_100', '80000.00'],
    ['ACTUAL', '100000.00'],
  ])(
    'загрузка 125 %%: без правила суммы нет, правило %s — %s ₸, источник прежний',
    async (overLimitRule, amount) => {
      const [project, worker] = [await s.project(), await s.person()];
      const rate = {
        perProjectAmount: '80000.00',
        payPercentSource: 'MANUAL',
      };
      await s.term(worker, {
        scheme: 'PER_PROJECT',
        ...rate,
        overLimitRule: null,
      });
      const { id } = await s.join(project, worker);
      const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
        where: { id },
      });
      await s.ops
        .put(`/project-assignments/${id}/pay-percent`, {
          version,
          projectPeriodId: project.period.id,
          source: 'MANUAL',
          percent: '125',
          reason: 'Согласовано',
          idempotencyKey: randomUUID(),
        })
        .expect(200);
      const measured = {
        details: { percent: { measured: '125' } },
      };
      expect(await s.lines((await s.calculate()).id, worker)).toMatchObject([
        { amount: null, gaps: ['OVER_LIMIT_RULE_NOT_SET'], ...measured },
      ]);

      await agree(worker, id, { ...rate, overLimitRule });
      expect(await s.lines((await s.calculate()).id, worker)).toMatchObject([
        { amount, gaps: [], ...measured },
      ]);
    },
  );

  it('расчёт Production не меняет суммы и статусы AdWave', async () => {
    const both = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
    });
    const { project: adwaveProject } = await signedProject(
      t,
      s.ops,
      s.accountant,
      { directionId: t.directions.ADWAVE },
    );
    await assignProject(s.ops, adwaveProject.id, both);
    const smm = await s.person();
    const { specializationId } = smm.projectRole;
    if (!specializationId) throw new Error('No specialization');
    await t.prisma.employee.update({
      where: { id: both.employee.id },
      data: {
        directions: { create: { directionId: s.directionId } },
        specializations: { create: { specializationId } },
      },
    });
    await s.financier.api
      .post('/adwave-payroll/runs', {
        month: DECEMBER,
        idempotencyKey: randomUUID(),
      })
      .expect(201);
    const adwave = async () => ({
      tables: await tableContents(t.prisma, 'adwave_%'),
      accruals: await t.prisma.accrual.findMany({
        where: { project: { directionId: t.directions.ADWAVE } },
        orderBy: { id: 'asc' },
      }),
      month: dataOf<object>(
        await s.financier.api
          .get(`/adwave-payroll/months/${DECEMBER}`)
          .expect(200),
      ),
    });
    const before = await adwave();
    expect(before.tables.adwave_payroll_runs).toMatchObject({ rows: 1 });

    const project = await s.project();
    const { id } = await assignProject(s.ops, project.id, {
      ...both,
      projectRole: smm.projectRole,
    });
    await agree(both, id, {
      perProjectAmount: '70000.00',
    });
    const run = await s.calculate();
    expect(await s.lines(run.id, both)).toMatchObject([{ amount: '70000.00' }]);
    expect(await adwave()).toEqual(before);
  });

  it('условия без права на них недоступны: ставку в расчёт подставить нельзя', async () => {
    const [project, worker, other] = [
      await s.project(),
      await s.person(),
      await s.person(),
    ];
    const { id, version } = await s.join(project, worker);
    const foreign = await s.term(other, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '90000.00',
    });
    const refused = await s.ops.put(`/project-assignments/${id}/payment-term`, {
      version,
      paymentTermId: foreign,
      validFrom: DECEMBER,
      reason: 'Чужая ставка',
    });
    expect(refused.status).toBeGreaterThanOrEqual(400);
    expect(errorOf(refused).code).toBeTruthy();
    expect(await s.lines((await s.calculate()).id, worker)).toMatchObject([
      { amount: null, state: 'NEEDS_CLARIFICATION' },
    ]);
  });
});
