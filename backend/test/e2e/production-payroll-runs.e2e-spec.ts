import { randomUUID } from 'node:crypto';
import { PayrollRunStore } from '../../src/modules/finance/application/production-payroll/payroll-run-store';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { dataOf, errorOf } from '../support/http';
import {
  type PayrollRunView,
  type PayrollStand,
  RUNS,
  payrollStand,
} from '../support/production-payroll';

/** ТЗ Production 3.2 §6 и ADR-36: запуск, версии, повтор запроса и защищённые суммы. */
describe('Запуски расчёта Production (e2e)', () => {
  let t: TestApp;
  let s: PayrollStand;
  let clock: SettableClock;
  beforeAll(async () => {
    clock = new SettableClock(new Date('2026-12-01T05:00:00Z'));
    t = await createTestApp({ clock });
    s = await payrollStand(t);
  });
  afterAll(async () => {
    await t.close();
  });

  /** Пример ТЗ: ставка 80 000 ₸ по выполнению плана, 12 роликов в плане. */
  const editor = async (accepted?: string) => {
    const project = await s.project();
    const worker = await s.person();
    const termId = await s.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '80000.00',
      payPercentSource: 'PLAN_COMPLETION',
    });
    const assignment = await s.join(project, worker, '12');
    if (accepted) await s.accept(project, worker, accepted);
    return { project, worker, termId, assignment };
  };
  const rate = async (runId: string, worker: Parameters<typeof s.lines>[1]) => {
    const [line, ...rest] = (await s.lines(runId, worker)).filter(
      ({ kind }) => kind === 'PROJECT_RATE',
    );
    if (!line || rest.length) throw new Error('Expected one project rate');
    return line;
  };

  it('9 из 12 роликов — 60 000 ₸; ещё один — новая версия, та же строка реестра', async () => {
    const f = await editor('9');
    const first = await s.calculate();
    expect(first).toMatchObject({
      versionNo: 1,
      status: 'ACTIVE',
      trigger: 'MANUAL',
      issueCount: 0,
    });
    const before = await rate(first.id, f.worker);
    expect(before).toMatchObject({ state: 'CALCULATED', amount: '60000.00' });

    await s.accept(f.project, f.worker, '1');
    const second = await s.calculate();
    expect(second.versionNo).toBe(2);
    const after = await rate(second.id, f.worker);
    expect(after).toMatchObject({
      amount: '66666.67',
      lineKey: before.lineKey,
      accrualId: before.accrualId,
    });
    expect(
      await t.prisma.accrual.findMany({
        where: { employeeId: f.worker.employee.id },
        select: { id: true, status: true, amountKzt: true },
      }),
    ).toEqual([
      {
        id: before.accrualId,
        status: 'DRAFT',
        amountKzt: expect.objectContaining({}) as object,
      },
    ]);

    // Прежняя версия осталась в истории вместе со своей суммой
    const previous = dataOf<PayrollRunView>(
      await s.financier.api.get(`${RUNS}/${first.id}`).expect(200),
    );
    expect(previous).toMatchObject({ versionNo: 1, status: 'SUPERSEDED' });
    expect((await rate(first.id, f.worker)).amount).toBe('60000.00');
  });

  it('ничего не изменилось — та же версия, обновилось только время проверки', async () => {
    const first = await s.calculate();
    clock.set('2026-12-01T06:00:00Z');
    const again = await s.calculate();
    expect(again).toMatchObject({
      id: first.id,
      versionNo: first.versionNo,
      createdAt: first.createdAt,
      refreshedAt: '2026-12-01T06:00:00.000Z',
    });
  });

  it('повтор с тем же ключом возвращает тот же запуск, другие параметры — конфликт', async () => {
    const idempotencyKey = randomUUID();
    const expectedVersion = (await s.active())?.versionNo ?? null;
    const first = await s.calculate({ idempotencyKey, expectedVersion });
    const f = await editor('3');
    const changed = await s.calculate();
    expect(changed.versionNo).toBe(first.versionNo + 1);
    // Запоздавший повтор старого запроса не пересчитывает и не затирает новый результат
    expect((await s.calculate({ idempotencyKey, expectedVersion })).id).toBe(
      first.id,
    );
    expect((await s.active())?.id).toBe(changed.id);
    expect((await rate(changed.id, f.worker)).amount).toBe('20000.00');
    for (const other of [{ month: '2027-01-01' }, { expectedVersion: 99 }]) {
      const response = await s.request({
        idempotencyKey,
        expectedVersion,
        ...other,
      });
      expect(response.status).toBe(409);
      expect(errorOf(response).code).toBe('IDEMPOTENCY_KEY_REUSED');
    }
  });

  it('устаревшая версия получает конфликт с номером действующей', async () => {
    const current = await s.calculate();
    const response = await s.request({ expectedVersion: null });
    expect(response.status).toBe(409);
    expect(errorOf(response)).toMatchObject({
      code: 'PAYROLL_RUN_OUTDATED',
      details: { currentVersion: current.versionNo },
    });
  });

  it('два одновременных запуска: одна новая версия и по одной строке на основание', async () => {
    const f = await editor('6');
    const expectedVersion = (await s.active())?.versionNo ?? null;
    const responses = await Promise.all([
      s.request({ expectedVersion }),
      s.request({ expectedVersion }),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect((await s.active())?.versionNo).toBe((expectedVersion ?? 0) + 1);
    expect(
      await t.prisma.accrual.count({
        where: { employeeId: f.worker.employee.id },
      }),
    ).toBe(1);
  });

  it('сбой записи оставляет прежний результат целиком, повтор выполняет расчёт', async () => {
    const f = await editor('9');
    const before = await s.active();
    const store = t.app.get(PayrollRunStore);
    const replace = jest
      .spyOn(store, 'replace')
      .mockRejectedValueOnce(new Error('Connection lost'));
    const idempotencyKey = randomUUID();
    expect((await s.request({ idempotencyKey })).status).toBe(500);
    replace.mockRestore();
    expect(await s.active()).toEqual(before);
    expect(
      await t.prisma.accrual.count({
        where: { employeeId: f.worker.employee.id },
      }),
    ).toBe(0);
    const { id } = await s.calculate({ idempotencyKey });
    expect((await rate(id, f.worker)).amount).toBe('60000.00');
  });

  it('основание снято — черновик отменён, вернулось — прежняя строка с тем же ID', async () => {
    const f = await editor('9');
    const { accrualId } = await rate((await s.calculate()).id, f.worker);
    const period = { projectPeriodId: f.project.period.id };
    const move = (startsOn: string, endsOn: string) =>
      t.prisma.projectPeriod.updateMany({
        where: { id: period.projectPeriodId },
        data: {
          startsOn: new Date(startsOn),
          endsOn: new Date(endsOn),
          prolongationDueOn: new Date(startsOn),
        },
      });
    const status = async () =>
      (
        await t.prisma.accrual.findUniqueOrThrow({
          where: { id: accrualId ?? '' },
        })
      ).status;
    await move('2027-02-01', '2027-02-28');
    const gone = await s.calculate();
    expect(await s.lines(gone.id, f.worker)).toEqual([]);
    expect(await status()).toBe('CANCELLED');
    await move('2026-12-01', '2026-12-31');
    const back = await s.calculate();
    expect((await rate(back.id, f.worker)).accrualId).toBe(accrualId);
    expect(await status()).toBe('DRAFT');
  });

  it('утверждённая сумма не меняется: рядом новая расчётная', async () => {
    const f = await editor('9');
    const first = await rate((await s.calculate()).id, f.worker);
    await t.prisma.accrual.updateMany({
      where: { id: first.accrualId ?? '' },
      data: {
        status: 'APPROVED',
        approvedAt: new Date(),
        approvedById: s.financier.user.id,
        basisConfirmedAt: new Date(),
        basisConfirmedById: s.financier.user.id,
      },
    });
    await s.accept(f.project, f.worker, '3');
    const run = await s.calculate();
    expect(await rate(run.id, f.worker)).toMatchObject({
      amount: '60000.00',
      isProtected: true,
      diverges: true,
      calculatedAmount: '80000.00',
    });
  });

  it('подтверждённый месяц кнопкой не пересчитать', async () => {
    const month = '2027-01-01';
    const where = { month: new Date(month) };
    await t.prisma.accrualPeriod.create({ data: where });
    await t.prisma.accrualPeriod.update({
      where,
      data: {
        status: 'CONFIRMED',
        confirmedAt: new Date(),
        confirmedById: s.financier.user.id,
      },
    });
    const response = await s.request({ month });
    expect(response.status).toBe(409);
    expect(errorOf(response).code).toBe('ACCRUAL_PERIOD_CLOSED');
  });

  it('права: чужая версия — 404, чужое направление и роль без расчёта — отказ', async () => {
    const { id } = await s.calculate();
    await s.financier.api.get(`${RUNS}/${randomUUID()}`).expect(404);
    const worker = await s.person();
    await worker.api.get(`${RUNS}/${id}`).expect(403);
    expect((await s.request({}, worker.api)).status).toBe(403);
    expect((await s.request({}, s.accountant)).status).toBe(403);
    expect((await s.request({ directionId: t.directions.ADWAVE })).status).toBe(
      422,
    );
    expect((await s.request({ month: '2026-12-02' })).status).toBe(400);
  });
});
