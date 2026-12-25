import { randomUUID } from 'node:crypto';
import { INITIAL_PAYROLL_RULES } from '../../src/modules/finance/domain/payroll-rules';
import { PayrollRunStore } from '../../src/modules/finance/application/production-payroll/payroll-run-store';
import { PayrollRefresher } from '../../src/modules/finance/application/production-payroll/payroll-refresher';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { type ApiClient, dataOf } from '../support/http';
import {
  DECEMBER,
  type PayrollRunView,
  type PayrollStand,
  payrollStand,
} from '../support/production-payroll';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

interface MonthState {
  state: string;
  periodStatus: string;
  run: PayrollRunView | null;
  pendingChanges: number;
  errorCode: string | null;
  nextAttemptAt: string | null;
  canCalculate: boolean;
  canAdjust: boolean;
  changes: { source: string; handledAt: string | null }[];
}

const START = '2026-12-01T05:00:00Z';

/** ТЗ Production 3.2 §6 и ADR-36 п. 9: правка → очередь → новая версия без ручного запуска. */
describe('Автоматическое обновление расчёта Production (e2e)', () => {
  let t: TestApp;
  let s: PayrollStand;
  let ceo: ApiClient;
  let clock: SettableClock;
  beforeAll(async () => {
    clock = new SettableClock(new Date(START));
    t = await createTestApp({ clock });
    s = await payrollStand(t);
    ceo = (await salesActor(t, [Role.CEO])).api;
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    clock.set(START);
  });

  const refresher = () => t.app.get(PayrollRefresher);
  const drain = () => refresher().drain();
  const month = async (api = s.financier.api) =>
    dataOf<MonthState>(
      await api
        .get(
          `/finance/production-payroll/months/${DECEMBER}?directionId=${s.directionId}`,
        )
        .expect(200),
    );
  const waiting = () =>
    t.prisma.payrollChange.findMany({ where: { handledAt: null } });
  const sources = async () => (await waiting()).map(({ source }) => source);
  /** Ставка 80 000 ₸ по выполнению плана: 12 роликов. */
  const editor = async () => {
    const project = await s.project();
    const worker = await s.person();
    await s.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '80000.00',
      payPercentSource: 'PLAN_COMPLETION',
    });
    return { project, worker, assignment: await s.join(project, worker, '12') };
  };
  type Editor = Awaited<ReturnType<typeof editor>>;
  const rate = async (runId: string | undefined, { worker }: Editor) =>
    (await s.lines(runId ?? '', worker)).find(
      ({ kind }) => kind === 'PROJECT_RATE',
    );

  it('до первого расчёта правки только отмечаются: черновик сам не появляется', async () => {
    await editor();
    expect(new Set(await sources())).toEqual(
      new Set(['PAYMENT_TERM', 'PROJECT', 'ASSIGNMENT']),
    );
    expect(await month()).toMatchObject({ state: 'NOT_CALCULATED', run: null });
    await drain();
    expect(await waiting()).toEqual([]);
    expect(await s.active()).toBeNull();
  });

  it('приёмка: прежний результат с отметкой, затем новая версия от автора правки', async () => {
    const f = await editor();
    await s.accept(f.project, f.worker, '9');
    const first = await s.calculate();
    expect((await month()).state).toBe('CURRENT');

    clock.set('2026-12-01T05:10:00Z');
    await s.accept(f.project, f.worker, '1');
    expect(await month()).toMatchObject({
      state: 'UPDATING',
      pendingChanges: 1,
      run: { id: first.id },
    });
    expect((await rate(first.id, f))?.amount).toBe('60000.00');

    await drain();
    const after = await month();
    expect(after).toMatchObject({
      state: 'CURRENT',
      pendingChanges: 0,
      run: { versionNo: first.versionNo + 1, trigger: 'AUTO' },
    });
    expect(after.changes[0]).toMatchObject({
      source: 'ACCEPTANCE',
      handledAt: expect.any(String) as string,
    });
    expect((await rate(after.run?.id, f))?.amount).toBe('66666.67');
    expect((await s.active())?.actorId).toBe(f.project.owner.user.id);
  });

  it('правка без влияния на суммы версию не создаёт', async () => {
    const before = await s.calculate();
    const project = await s.project();
    await s.calculate();
    const current = await s.active();
    expect(current?.versionNo).toBe(before.versionNo + 1);
    const { version } = await t.prisma.project.findUniqueOrThrow({
      where: { id: project.id },
    });
    await s.ops
      .patch(`/projects/${project.id}`, { version, description: 'Уточнили' })
      .expect(200);
    expect(await sources()).toEqual(['PROJECT']);
    clock.set('2026-12-01T06:00:00Z');
    await drain();
    expect(await s.active()).toMatchObject({
      id: current?.id,
      refreshedAt: new Date('2026-12-01T06:00:00Z'),
    });
  });

  it('календарь, правила и отклонённая правка: что попадает в очередь', async () => {
    await drain();
    await ceo
      .put('/finance/calendar/days/2026-12-16', {
        isWorking: false,
        name: 'День Независимости',
      })
      .expect(200);
    expect(await sources()).toEqual(
      (await t.prisma.direction.findMany({ where: { adwavePay: false } })).map(
        () => 'WORK_CALENDAR',
      ),
    );
    await drain();

    const draft = dataOf<{ id: string; version: number }>(
      await ceo
        .post('/finance/payroll-rules', {
          directionId: s.directionId,
          effectiveMonth: DECEMBER,
          rules: INITIAL_PAYROLL_RULES,
          reason: 'Приказ',
          idempotencyKey: randomUUID(),
        })
        .expect(201),
    );
    // Черновик правил на расчёт не влияет
    expect(await sources()).toEqual([]);
    const publish = (version: number) =>
      ceo.post(`/finance/payroll-rules/${draft.id}/publish`, {
        version,
        reason: 'Приказ',
        idempotencyKey: randomUUID(),
      });
    await publish(draft.version + 5).expect(409);
    expect(await sources()).toEqual([]);
    await publish(draft.version).expect(200);
    expect(await sources()).toEqual(['PAYROLL_RULES']);
    await drain();
  });

  it('сбой: прежний результат, причина и повтор по времени; новая правка не ждёт', async () => {
    const f = await editor();
    await s.accept(f.project, f.worker, '9');
    const before = await s.calculate();
    const replace = jest
      .spyOn(t.app.get(PayrollRunStore), 'replace')
      .mockRejectedValue(new Error('Connection lost'));
    await s.accept(f.project, f.worker, '1');
    await drain();
    expect(await month()).toMatchObject({
      state: 'FAILED',
      errorCode: 'PAYROLL_REFRESH_FAILED',
      nextAttemptAt: '2026-12-01T05:00:30.000Z',
      run: { id: before.id },
    });
    expect((await rate(before.id, f))?.amount).toBe('60000.00');
    await drain();
    expect(replace).toHaveBeenCalledTimes(1);

    clock.set('2026-12-01T05:00:31Z');
    await drain();
    expect(replace).toHaveBeenCalledTimes(2);
    expect((await month()).nextAttemptAt).toBe('2026-12-01T05:01:31.000Z');

    replace.mockRestore();
    await s.accept(f.project, f.worker, '1');
    expect((await month()).state).toBe('UPDATING');
    await drain();
    const after = await month();
    expect(after).toMatchObject({ state: 'CURRENT', errorCode: null });
    expect((await rate(after.run?.id, f))?.amount).toBe('73333.33');
  });

  it('правка мимо очереди: её находит сверка', async () => {
    const f = await editor();
    await s.accept(f.project, f.worker, '9');
    const before = await s.calculate();
    await s.movePeriod(f.project, '2027-02-01', '2027-02-28');
    await drain();
    expect((await s.active())?.id).toBe(before.id);
    await refresher().sweep();
    const after = await s.active();
    expect(after?.versionNo).toBe(before.versionNo + 1);
    expect(await rate(after?.id, f)).toBeUndefined();
  });

  it('кто что видит: причины — с правом на основания, чужая роль — отказ', async () => {
    expect(await month()).toMatchObject({
      canCalculate: true,
      canAdjust: false,
    });
    expect((await month(s.accountant)).canCalculate).toBe(false);
    const worker = await s.person();
    const path = `/finance/production-payroll/months/${DECEMBER}`;
    await worker.api.get(`${path}?directionId=${s.directionId}`).expect(403);
    await s.financier.api
      .get(`${path}?directionId=${t.directions.ADWAVE}`)
      .expect(422);
    await s.financier.api.get(path).expect(400);
  });

  // Последним: подтверждённый декабрь закрывает приёмки и расчёт для остальных тестов
  it('подтверждённый месяц: суммы прежние, расхождение видно в новой версии', async () => {
    const f = await editor();
    await s.accept(f.project, f.worker, '9');
    const before = await s.calculate();
    const period = { month: new Date(DECEMBER) };
    const approved = {
      status: 'APPROVED',
      approvedAt: clock.now(),
      approvedById: s.financier.user.id,
    } as const;
    const drafts = { accrualMonth: period.month, status: 'DRAFT' } as const;
    await t.prisma.accrual.updateMany({
      where: { ...drafts, kind: 'PROJECT_RATE' },
      data: {
        ...approved,
        basisConfirmedAt: clock.now(),
        basisConfirmedById: s.financier.user.id,
      },
    });
    await t.prisma.accrual.updateMany({ where: drafts, data: approved });
    await t.prisma.accrual.updateMany({
      where: { accrualMonth: period.month, status: 'NEEDS_REVIEW' },
      data: { status: 'CANCELLED' },
    });
    await t.prisma.accrualPeriod.update({
      where: period,
      data: {
        status: 'CONFIRMED',
        confirmedAt: clock.now(),
        confirmedById: s.financier.user.id,
      },
    });
    const registry = () =>
      t.prisma.accrual.findMany({
        where: { accrualMonth: period.month },
        orderBy: { id: 'asc' },
      });
    const saved = await registry();
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: f.assignment.id },
    });
    await s.ops
      .put(`/project-assignments/${f.assignment.id}/pay-percent`, {
        version,
        projectPeriodId: f.project.period.id,
        source: 'MANUAL',
        percent: '50',
        reason: 'Согласовано с руководителем',
        idempotencyKey: randomUUID(),
      })
      .expect(200);
    expect(await sources()).toContain('PAY_PERCENT');
    await drain();
    const after = await month();
    expect(after).toMatchObject({
      state: 'LOCKED',
      periodStatus: 'CONFIRMED',
      run: { versionNo: before.versionNo + 1 },
    });
    expect(await rate(after.run?.id, f)).toMatchObject({
      amount: '60000.00',
      isProtected: true,
      diverges: true,
      calculatedAmount: '40000.00',
    });
    expect(await registry()).toEqual(saved);
  });
});
