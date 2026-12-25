import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type AssignmentView,
  allocate,
  assignProject,
  projectActor,
  signedProject,
} from '../support/projects';
import {
  type AcceptanceView,
  type WorkTaskView,
  submitTask,
} from '../support/work';

interface Term {
  id: string;
}
interface TeamRow extends AssignmentView {
  paymentTerm?: Term | null;
  rateStatus?: string;
  paymentTermSegments?: {
    validFrom: string;
    validTo: string | null;
    paymentTerm: Term | null;
  }[];
}

/** 23:00 15 декабря и 01:00 16 декабря в Алматы: дата агентства, а не UTC. */
const EVENING_15 = '2026-12-15T18:00:00Z';
const NIGHT_16 = '2026-12-15T20:00:00Z';

/** Смена ставки внутри участия (ТЗ Production 3.1 §3, ADR-35 п. 4). Суммы вымышлены. */
describe('Отрезки условий назначения (e2e)', () => {
  let t: TestApp;
  let ops: ApiClient;
  let accountant: ApiClient;
  let financier: ApiClient;
  const clock = new SettableClock(new Date(EVENING_15));
  beforeAll(async () => {
    t = await createTestApp({ clock });
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    financier = (await salesActor(t, [Role.FINANCIER])).api;
  });
  beforeEach(() => {
    clock.set(EVENING_15);
  });
  afterAll(async () => {
    await t.close();
  });

  const rate = (amount: string, validFrom: string) => ({
    scheme: 'PER_PROJECT',
    perProjectAmount: amount,
    validFrom,
    reason: 'Согласовано',
  });
  /** Участник с 1 декабря по ставке `first`; `second` действует с 16-го. */
  const fixture = async () => {
    const owner = await projectActor(t, Role.OPERATIONS_MARKETER);
    const worker = await projectActor(t, Role.PERFORMER);
    const path = `/employees/${worker.employee.id}/payment-terms`;
    const first = dataOf<Term>(
      await ops.post(path, rate('80000.00', '2026-12-01')).expect(201),
    );
    const { project } = await signedProject(t, ops, accountant, {
      responsibleUserId: owner.user.id,
    });
    await assignProject(ops, project.id, owner);
    const { version } = dataOf<{ version: number }>(
      await ops.get(`/projects/${project.id}`).expect(200),
    );
    const assignment = dataOf<AssignmentView>(
      await ops
        .post(`/projects/${project.id}/assignments`, {
          version,
          employeeId: worker.employee.id,
          projectRoleId: worker.projectRole.id,
          validFrom: '2026-12-01',
        })
        .expect(201),
    );
    const second = dataOf<Term>(
      await ops
        .post(`${path}/${first.id}/versions`, rate('100000.00', '2026-12-16'))
        .expect(201),
    );
    const row = async (api = ops) => {
      const found = dataOf<{ items: TeamRow[] }>(
        await api
          .get(`/projects/${project.id}/assignments?limit=100`)
          .expect(200),
      ).items.find(({ id }) => id === assignment.id);
      if (!found) throw new Error('Assignment is not in the team');
      return found;
    };
    const choose = async (
      paymentTermId: string | null,
      validFrom?: string,
      reason = 'Индексация',
    ) =>
      ops.put(`/project-assignments/${assignment.id}/payment-term`, {
        version: (await row()).version,
        paymentTermId,
        ...(validFrom && { validFrom }),
        reason,
      });
    return { owner, worker, project, assignment, first, second, row, choose };
  };
  const segments = (row: TeamRow) =>
    row.paymentTermSegments?.map(({ validFrom, validTo, paymentTerm }) => [
      validFrom,
      validTo,
      paymentTerm?.id ?? null,
    ]);

  it('новая ставка с 16-го не меняет часть до 15-го, карточка показывает ставку на сегодня', async () => {
    const f = await fixture();
    expect(segments(await f.row())).toEqual([['2026-12-01', null, f.first.id]]);
    await f.choose(f.second.id, '2026-12-16').then((r) => {
      expect(r.status).toBe(200);
    });
    const changed = [
      ['2026-12-01', '2026-12-16', f.first.id],
      ['2026-12-16', null, f.second.id],
    ];
    const before = await f.row();
    expect(segments(before)).toEqual(changed);
    expect(before.paymentTerm?.id).toBe(f.first.id);

    clock.set(NIGHT_16);
    const after = await f.row();
    expect(segments(after)).toEqual(changed);
    expect(after.paymentTerm?.id).toBe(f.second.id);

    const audit = await t.prisma.auditLog.findFirstOrThrow({
      where: { entityType: 'ProjectAssignment', entityId: f.assignment.id },
      orderBy: { occurredAt: 'desc' },
    });
    expect(audit).toMatchObject({
      reason: 'Индексация',
      changes: {
        paymentTermId: { from: f.first.id, to: f.second.id },
        paymentTermFrom: { from: '2026-12-01', to: '2026-12-16' },
      },
    });
  });

  it('дата раньше последней смены и чужая дата ставки отклоняются, исправляется только последний отрезок', async () => {
    const f = await fixture();
    expect(errorOf(await f.choose(f.second.id, '2026-12-10')).code).toBe(
      'ASSIGNMENT_PAYMENT_TERM_INVALID',
    );
    expect((await f.choose(f.second.id, '2026-12-16')).status).toBe(200);
    const early = await f.choose(f.first.id, '2026-12-05');
    expect(early.status).toBe(422);
    expect(errorOf(early)).toMatchObject({
      code: 'ASSIGNMENT_TERM_DATE_INVALID',
      details: { field: 'validFrom', from: '2026-12-16' },
    });

    expect((await f.choose(null, undefined, 'Пересматриваем')).status).toBe(
      200,
    );
    expect(segments(await f.row())).toEqual([
      ['2026-12-01', '2026-12-16', f.first.id],
      ['2026-12-16', null, null],
    ]);
    clock.set(NIGHT_16);
    expect(await f.row()).toMatchObject({
      paymentTerm: null,
      rateStatus: 'NOT_AGREED',
    });
  });

  it('приёмка закрепляет ставку на свою дату', async () => {
    const f = await fixture();
    const item = f.project.latestPeriod.items[0];
    if (!item) throw new Error('No scope item');
    await allocate(ops, f.project.id, item.id, f.assignment.id, '2').then(
      (r) => {
        expect(r.status).toBe(200);
      },
    );
    expect((await f.choose(f.second.id, '2026-12-16')).status).toBe(200);
    const accepted = async () => {
      const task = dataOf<WorkTaskView>(
        await f.owner.api
          .post('/tasks', {
            title: 'Ролик',
            projectId: f.project.id,
            projectPeriodId: f.project.latestPeriod.id,
            scopeItemId: item.id,
            assigneeEmployeeId: f.worker.employee.id,
            plannedVolume: '1',
          })
          .expect(201),
      );
      const { version } = await submitTask(f.worker.api, task);
      const { id } = dataOf<AcceptanceView>(
        await f.owner.api
          .post(`/tasks/${task.id}/accept`, { version })
          .expect(200),
      );
      return t.prisma.taskAcceptance.findUniqueOrThrow({ where: { id } });
    };
    expect((await accepted()).paymentTermId).toBe(f.first.id);
    clock.set(NIGHT_16);
    expect((await accepted()).paymentTermId).toBe(f.second.id);
  });

  it('расчёт: у каждого отрезка своя строка и свои рабочие дни периода', async () => {
    const f = await fixture();
    expect((await f.choose(f.second.id, '2026-12-16')).status).toBe(200);
    await t.prisma.projectPeriod.updateMany({
      where: { projectId: f.project.id },
      data: { endsOn: new Date('2027-01-31') },
    });
    const lines = async (month: string) =>
      dataOf<{
        items: {
          assignmentId: string | null;
          amount: string | null;
          workingDays: number | null;
          blockers: string[];
        }[];
      }>(
        await financier
          .post(`/finance/accrual-periods/${month}/preview`)
          .expect(200),
      )
        .items.filter((item) => item.assignmentId === f.assignment.id)
        .map(({ amount, workingDays, blockers }) => ({
          amount,
          workingDays,
          blockers,
        }));
    // Ставка — за период с 1 декабря по 31 января: 44 будних дня
    expect(await lines('2026-12-01')).toEqual([
      { amount: '20000.00', workingDays: 11, blockers: [] },
      { amount: '27272.73', workingDays: 12, blockers: [] },
    ]);
    expect(await lines('2027-01-01')).toEqual([
      { amount: '47727.27', workingDays: 21, blockers: [] },
    ]);
  });

  it('без права на оплату отрезков нет в ответе', async () => {
    const f = await fixture();
    const row = await f.row(f.owner.api);
    expect(row).not.toHaveProperty('paymentTermSegments');
    expect(row).not.toHaveProperty('paymentTerm');
  });
});
