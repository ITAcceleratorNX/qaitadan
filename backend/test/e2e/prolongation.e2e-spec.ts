import { Role } from '../support/roles';
import { Clock } from '../../src/platform/time/clock';
import { ProlongationTasks } from '../../src/modules/work';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import {
  type PeriodView,
  projectActor,
  signedProject,
  assignProject,
} from '../support/projects';

/** Часы, которые тест переводит на нужную дату. */
class SettableClock extends Clock {
  constructor(public at: Date) {
    super();
  }
  now() {
    return this.at;
  }
}

interface Prolongation {
  periodId: string;
  periodVersion: number;
  dueOn: string;
  taskFrom: string;
  result: string;
  overdue: boolean;
  blocker: string | null;
  preparation: string;
  responsible: { employeeId: string; fullName: string } | null;
  notes: { version: number; callEventId: string | null } | null;
  task: { id: string; status: string } | null;
}

describe('Пролонгация: автозадача, подготовка, созвон и итог (ТЗ §4)', () => {
  let t: TestApp;
  let clock: SettableClock;
  let ops: ApiClient;
  let accountant: ApiClient;
  let sweep: () => Promise<number>;
  /** Сессия живёт 14 дней: тест держит часы в пределах 14.12–27.12 и входит заново в каждом тесте. */
  const BASE = '2026-12-14';
  const at = (date: string) => {
    clock.at = new Date(`${date}T06:00:00Z`);
  };
  /** День до даты: задачи ещё нет. */
  const prevDay = (date: string) =>
    new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000)
      .toISOString()
      .slice(0, 10);
  const maxDate = (a: string, b: string) => (a > b ? a : b);
  beforeAll(async () => {
    clock = new SettableClock(new Date(`${BASE}T06:00:00Z`));
    t = await createTestApp({ clock });
    const tasks = t.app.get(ProlongationTasks);
    sweep = () => tasks.sweep();
  });
  beforeEach(async () => {
    at(BASE);
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  async function ownedProject(direction: 'QAITADAN' | 'ADWAVE') {
    const directionId = t.directions[direction];
    const owner = await projectActor(
      t,
      direction === 'QAITADAN' ? Role.OPERATIONS_MARKETER : Role.TEAM_LEAD,
      { directionId },
    );
    const { project } = await signedProject(t, ops, accountant, {
      directionId,
      responsibleUserId: owner.user.id,
    });
    await assignProject(ops, project.id, owner);
    return { owner, project, periodId: project.latestPeriod.id };
  }
  const tasksOf = (periodId: string) =>
    t.prisma.task.findMany({
      where: { projectPeriodId: periodId, type: 'PROLONGATION_REPORT' },
    });
  const view = async (api: ApiClient, periodId: string) =>
    dataOf<Prolongation>(
      await api.get(`/prolongations/${periodId}`).expect(200),
    );

  it('за 5 дней задача ставится один раз нужному ответственному Qaitadan и Adwave', async () => {
    const q = await ownedProject('QAITADAN');
    const a = await ownedProject('ADWAVE');
    const first = await view(ops, q.periodId);
    expect(first).toMatchObject({ blocker: null, result: 'PENDING' });
    // До даты «за 5 дней» задачи нет
    at(prevDay(first.taskFrom));
    await sweep();
    expect(await tasksOf(q.periodId)).toHaveLength(0);
    // Пропущенный запуск: проверка на день позже всё равно ставит задачу
    const later = await view(ops, a.periodId);
    at(maxDate(first.taskFrom, later.taskFrom));
    await Promise.all([sweep(), sweep()]);
    await sweep();
    for (const { periodId, owner } of [q, a]) {
      const tasks = await tasksOf(periodId);
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({
        status: 'ASSIGNED',
        assigneeEmployeeId: owner.employee.id,
        assignerUserId: owner.user.id,
      });
    }
    // Вручную такую задачу не поставить и не изменить
    const [task] = await tasksOf(q.periodId);
    expect(
      errorOf(
        await q.owner.api
          .patch(`/tasks/${task?.id}`, { version: task?.version, title: 'X' })
          .expect(422),
      ).code,
    ).toBe('TASK_SYSTEM_MANAGED');
  });

  it('перенос даты меняет срок той же задачи; подготовка и созвон переводят её в работу', async () => {
    const { owner, periodId } = await ownedProject('QAITADAN');
    const before = await view(ops, periodId);
    at(before.taskFrom);
    await sweep();
    const [task] = await tasksOf(periodId);
    const period = await t.prisma.projectPeriod.findUniqueOrThrow({
      where: { id: periodId },
    });
    const moved = dataOf<PeriodView>(
      await owner.api
        .patch(`/project-periods/${periodId}`, {
          version: period.version,
          startsOn: '2026-12-01',
          endsOn: '2026-12-30',
        })
        .expect(200),
    );
    const after = await tasksOf(periodId);
    expect(after).toHaveLength(1);
    expect(after[0]?.id).toBe(task?.id);
    expect(after[0]?.dueAt?.toISOString()).not.toBe(task?.dueAt?.toISOString());
    expect(moved.prolongationDueOn).toBe('2026-12-25');

    const report = dataOf<Prolongation>(
      await owner.api
        .put(`/prolongations/${periodId}/report`, {
          version: 0,
          reportReady: true,
          reportComment: 'Отчёт за декабрь',
          reportUrl: 'https://docs.example.test/report',
        })
        .expect(200),
    );
    expect(report).toMatchObject({
      preparation: 'REPORT_READY',
      task: { status: 'IN_PROGRESS' },
    });
    // Устаревшая версия — 409
    await owner.api
      .put(`/prolongations/${periodId}/report`, {
        version: 0,
        reportReady: false,
      })
      .expect(409);
    // Проведённый созвон без итогов не сохраняется
    expect(
      errorOf(
        await owner.api
          .put(`/prolongations/${periodId}/call`, {
            version: 1,
            callHeld: true,
            callAt: '2026-12-22T10:00:00+05:00',
          })
          .expect(422),
      ).code,
    ).toBe('PROLONGATION_CALL_INCOMPLETE');
    const planned = dataOf<Prolongation>(
      await owner.api
        .put(`/prolongations/${periodId}/call`, {
          version: 1,
          callHeld: false,
          callAt: '2026-12-22T10:00:00+05:00',
        })
        .expect(200),
    );
    const eventId = planned.notes?.callEventId;
    expect(eventId).toBeTruthy();
    // Перенос обновляет то же событие календаря
    const rescheduled = dataOf<Prolongation>(
      await owner.api
        .put(`/prolongations/${periodId}/call`, {
          version: 2,
          callHeld: true,
          callAt: '2026-12-23T11:00:00+05:00',
          callSummary: 'Клиент доволен',
          callFeedback: 'Больше видео',
          nextPlan: '4 ролика в январе',
        })
        .expect(200),
    );
    expect(rescheduled).toMatchObject({
      preparation: 'CALL_HELD',
      notes: { callEventId: eventId },
    });
    const event = await t.prisma.event.findUniqueOrThrow({
      where: { id: eventId ?? '' },
    });
    expect(event).toMatchObject({ type: 'REPORT_CALL', version: 2 });
    expect(event.startsAt.toISOString()).toBe('2026-12-23T06:00:00.000Z');
    expect(
      await t.prisma.event.count({
        where: { projectId: event.projectId, type: 'REPORT_CALL' },
      }),
    ).toBe(1);
    // История сохранена
    const detail = await owner.api
      .get(`/prolongations/${periodId}`)
      .expect(200);
    expect(
      dataOf<{ history: { subject: string }[] }>(detail).history.filter(
        (h) => h.subject === 'PREPARATION',
      ),
    ).toHaveLength(3);
  });

  it('«Не продлён» без причины отклоняется; итог закрывает задачу и новых не ставит', async () => {
    const { owner, periodId } = await ownedProject('QAITADAN');
    const state = await view(ops, periodId);
    at(state.taskFrom);
    await sweep();
    expect(
      errorOf(
        await owner.api
          .post(`/project-periods/${periodId}/prolongation`, {
            version: state.periodVersion,
            result: 'NOT_EXTENDED',
          })
          .expect(422),
      ).code,
    ).toBe('PROLONGATION_REASON_REQUIRED');
    // «Продлён» — результат переговоров: без проведённого созвона не записывается
    expect(
      errorOf(
        await owner.api
          .post(`/project-periods/${periodId}/prolongation`, {
            version: state.periodVersion,
            result: 'EXTENDED',
          })
          .expect(422),
      ).code,
    ).toBe('PROLONGATION_CALL_REQUIRED');
    const reason = await t.prisma.prolongationRefusalReason.findFirstOrThrow({
      where: { isActive: true },
    });
    const decision = await owner.api.post(
      `/project-periods/${periodId}/prolongation`,
      {
        version: state.periodVersion,
        result: 'NOT_EXTENDED',
        refusalReasonId: reason.id,
        comment: 'Бюджет сокращён',
      },
    );
    expect(decision.status).toBe(200);
    await sweep();
    const tasks = await tasksOf(periodId);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]?.status).toBe('ACCEPTED');
    const decided = await view(ops, periodId);
    expect(decided).toMatchObject({
      result: 'NOT_EXTENDED',
      refusalReasonName: reason.name,
      overdue: false,
    });
    // Проект не закрыт и не удалён автоматически
    expect(
      await t.prisma.project.count({
        where: { periods: { some: { id: periodId } } },
      }),
    ).toBe(1);
  });

  it('без ответственного — блокер и нет задачи; просрочка видна, проект не закрывается', async () => {
    const { project } = await signedProject(t, ops, accountant);
    const periodId = project.latestPeriod.id;
    const state = await view(ops, periodId);
    expect(state).toMatchObject({
      blocker: 'NO_RESPONSIBLE',
      responsible: null,
    });
    at(state.dueOn);
    await sweep();
    expect(await tasksOf(periodId)).toHaveLength(0);
    at('2026-12-27');
    const overdue = await view(ops, periodId);
    expect(overdue).toMatchObject({ overdue: true, result: 'PENDING' });
    const page = dataOf<{ items: Prolongation[] }>(
      await ops
        .get('/prolongations')
        .query({ state: 'OVERDUE', projectId: project.id })
        .expect(200),
    );
    expect(page.items.map((i) => i.periodId)).toEqual([periodId]);
    const blocked = dataOf<{ items: Prolongation[] }>(
      await ops
        .get('/prolongations')
        .query({ state: 'BLOCKED', projectId: project.id })
        .expect(200),
    );
    expect(blocked.items).toHaveLength(1);
  });

  it('доступ: свои проекты у ответственного, РОП и исполнитель без пролонгаций', async () => {
    const { owner, periodId } = await ownedProject('QAITADAN');
    const stranger = await projectActor(t, Role.OPERATIONS_MARKETER);
    await stranger.api.get(`/prolongations/${periodId}`).expect(404);
    const list = dataOf<{ items: Prolongation[] }>(
      await stranger.api.get('/prolongations').expect(200),
    );
    expect(list.items.map((i) => i.periodId)).not.toContain(periodId);
    await stranger.api
      .put(`/prolongations/${periodId}/report`, {
        version: 0,
        reportReady: true,
      })
      .expect(404);
    // Руководство видит, но записывает только ответственный
    expect(
      errorOf(
        await ops
          .put(`/prolongations/${periodId}/report`, {
            version: 0,
            reportReady: true,
          })
          .expect(403),
      ).code,
    ).toBe('FORBIDDEN');
    for (const role of [Role.SALES_HEAD, Role.PERFORMER]) {
      const actor = await salesActor(t, [role]);
      await actor.api.get('/prolongations').expect(403);
    }
    await owner.api.get(`/prolongations/${periodId}`).expect(200);
  });
});
