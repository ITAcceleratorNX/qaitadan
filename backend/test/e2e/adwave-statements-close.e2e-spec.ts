import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { dataOf, errorOf } from '../support/http';
import { DEC, NOV, adwaveNovember } from '../support/adwave-statements';

/**
 * ТЗ 2.3–2.4 §4: закрытие и переносы одной транзакцией. Предварительный перенос с тем же
 * ключом и той же суммой закрепляется без дубля; с другой суммой закрытие останавливается,
 * ничего не записав, — ведомость остаётся утверждённой, повтор безопасен.
 */
type Setup = Awaited<ReturnType<typeof adwaveNovember>>;

describe('AdWave 2.3–2.4: откат закрытия и существующий перенос', () => {
  let t: TestApp;
  let s: Setup;
  let november: string;
  let december: string;

  const approveNovember = async () => {
    november = dataOf<{ id: string }>(
      await s.financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
    await s.financier
      .post(`/adwave-payroll/statements/${november}/submit`, { revision: 1 })
      .expect(200);
    await s.approver
      .post(`/adwave-payroll/statements/${november}/approve`, {
        revision: 1,
        idempotencyKey: 'approve',
      })
      .expect(200);
  };
  /** Перенос, записанный раньше: ссылается на декабрьскую ведомость. */
  const preliminary = async (amount: string) => {
    const assignment = await t.prisma.projectAssignment.findFirstOrThrow({
      where: { projectId: s.project.id, employeeId: s.target.employee.id },
    });
    await t.prisma.adwavePayrollCarryover.create({
      data: {
        directionId: t.directions.ADWAVE,
        statementId: december,
        sourceRevision: 1,
        sourceMonth: new Date(NOV),
        targetMonth: new Date(DEC),
        periodId: s.project.latestPeriod.id,
        projectId: s.project.id,
        assignmentId: assignment.id,
        employeeId: s.target.employee.id,
        projectRoleId: s.target.projectRole.id,
        roleCode: 'TARGETOLOGIST',
        periodStartsOn: new Date('2026-11-02'),
        fromDay: new Date('2026-12-01'),
        toDay: new Date('2026-12-01'),
        days: 1,
        periodDays: 22,
        sharePercent: '100',
        fullAmount: '70000',
        amount,
      },
    });
  };
  const close = (key: string) =>
    s.decider.post(`/adwave-payroll/statements/${november}/close`, {
      revision: 1,
      idempotencyKey: key,
    });

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    s = await adwaveNovember(t);
    await s.recalc(DEC, 'dec-1');
    december = dataOf<{ id: string }>(
      await s.financier
        .post('/adwave-payroll/statements', { month: DEC })
        .expect(201),
    ).id;
    await approveNovember();
  });
  afterAll(async () => {
    await t.close();
  });

  it('перенос с другой суммой уже есть: закрытие откатывается целиком, ведомость утверждена', async () => {
    // 70 000 × 1 / 22 = 3 181,81… ₸; записано 3 000 ₸
    await preliminary('3000');
    for (const key of ['close-1', 'close-2'])
      expect(errorOf(await close(key).expect(409)).code).toBe(
        'ADWAVE_STATEMENT_TARGET_LOCKED',
      );
    const after = await s.statement(november, s.decider);
    expect(after.status).toBe('APPROVED');
    expect(after.events.map((e) => e.toStatus)).not.toContain('CLOSED');
    // Ни одной новой строки переноса: лид и прочие части тоже не записаны
    expect(
      await t.prisma.adwavePayrollCarryover.count({
        where: { statementId: november },
      }),
    ).toBe(0);
    expect(await t.prisma.adwavePayrollCarryover.count()).toBe(1);
  });
});

describe('AdWave 2.3–2.4: существующий перенос с той же суммой закрепляется', () => {
  let t: TestApp;
  let s: Setup;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    s = await adwaveNovember(t);
  });
  afterAll(async () => {
    await t.close();
  });

  it('повторное закрытие не удваивает остаток: одна часть — один перенос', async () => {
    const id = dataOf<{ id: string }>(
      await s.financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
    await s.financier
      .post(`/adwave-payroll/statements/${id}/submit`, { revision: 1 })
      .expect(200);
    await s.approver
      .post(`/adwave-payroll/statements/${id}/approve`, {
        revision: 1,
        idempotencyKey: 'a',
      })
      .expect(200);
    await s.decider
      .post(`/adwave-payroll/statements/${id}/close`, {
        revision: 1,
        idempotencyKey: 'c',
      })
      .expect(200);
    const carried = await t.prisma.adwavePayrollCarryover.findMany({
      where: { targetMonth: new Date(DEC) },
      select: { employeeId: true, amount: true },
    });
    expect(carried).toHaveLength(2);
    expect(new Set(carried.map((c) => c.employeeId)).size).toBe(2);
  });
});
