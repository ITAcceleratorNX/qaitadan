import { strFromU8, unzipSync } from 'fflate';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { dataOf, errorOf } from '../support/http';
import {
  DEC,
  EIGHT,
  NOV,
  adwaveNovember,
  type Rows,
  type Statement,
} from '../support/adwave-statements';

/**
 * ТЗ 2.3–2.4 AdWave: ведомость от черновика до закрытия, снятие с проверки при изменении
 * данных, возврат с причиной, устаревшая версия, повтор решения, раздельные права, перенос
 * DR.ZUB в уже созданный декабрь ровно один раз, поздняя поправка и выгрузка в Excel.
 */
type Setup = Awaited<ReturnType<typeof adwaveNovember>>;

describe('AdWave 2.3–2.4: ведомость месяца и закрытие', () => {
  let t: TestApp;
  let financier: Setup['financier'];
  let approver: Setup['approver'];
  let decider: Setup['decider'];
  let target: Setup['target'];
  let evaluate: Setup['evaluate'];
  let recalc: Setup['recalc'];
  let statement: Setup['statement'];
  let incoming: Setup['incoming'];
  let november: string;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ({
      financier,
      approver,
      decider,
      target,
      evaluate,
      recalc,
      statement,
      incoming,
    } = await adwaveNovember(t));
  });
  afterAll(async () => {
    await t.close();
  });

  it('месяц без ведомости: доступно «Сформировать»; повтор не создаёт дубль', async () => {
    const month = dataOf<{ statement: Statement | null; actions: string[] }>(
      await financier
        .get(`/adwave-payroll/statements/months/${NOV}`)
        .expect(200),
    );
    expect(month).toMatchObject({ statement: null, actions: ['FORM'] });
    november = dataOf<{ id: string }>(
      await financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
    const again = dataOf<{ id: string }>(
      await financier
        .post('/adwave-payroll/statements', { month: '2026-11-20' })
        .expect(201),
    );
    expect(again.id).toBe(november);
    const draft = await statement(november);
    expect(draft).toMatchObject({
      status: 'DRAFT',
      revision: 1,
      blockers: [],
      actions: ['FORM', 'SUBMIT'],
      totals: { employees: 2 },
    });
    expect(
      await t.prisma.adwavePayrollStatementVersion.count({
        where: { statementId: november },
      }),
    ).toBe(1);
  });

  it('строки: разворот по проектам, фильтр не меняет итог ведомости', async () => {
    const all = dataOf<Rows>(
      await financier
        .get(`/adwave-payroll/statements/${november}/rows?limit=50`)
        .expect(200),
    );
    expect(all.meta.total).toBe(2);
    const own = dataOf<Rows>(
      await financier
        .get(
          `/adwave-payroll/statements/${november}/rows?employeeId=${target.employee.id}`,
        )
        .expect(200),
    );
    expect(own.items).toHaveLength(1);
    expect(own.selectedPreliminary).toBe('66818');
    expect(
      own.items[0]?.roles[0]?.projects[0]?.parts.map((p) => [
        p.month,
        p.amount,
      ]),
    ).toEqual([
      [NOV, '66818'],
      [DEC, '3182'],
    ]);
    expect((await statement(november)).totals?.preliminary).not.toBe(
      own.selectedPreliminary,
    );
  });

  it('пока ведомость на проверке, изменили оценку: она снята с проверки, «Нужен пересчёт»', async () => {
    await financier
      .post(`/adwave-payroll/statements/${november}/submit`, { revision: 1 })
      .expect(200);
    expect((await statement(november)).status).toBe('ON_REVIEW');
    await evaluate(target, 1, EIGHT).expect(200);
    const withdrawn = await statement(november);
    expect(withdrawn).toMatchObject({
      status: 'DRAFT',
      needsRecalculation: true,
      blockers: ['RUN_STALE'],
    });
    expect(withdrawn.events[0]).toMatchObject({
      fromStatus: 'ON_REVIEW',
      toStatus: 'DRAFT',
    });
    // Утвердить старую версию сервер не даёт
    expect(
      errorOf(
        await approver
          .post(`/adwave-payroll/statements/${november}/approve`, {
            revision: 1,
            idempotencyKey: 'stale',
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_STATEMENT_TRANSITION');
    expect(
      errorOf(
        await financier
          .post(`/adwave-payroll/statements/${november}/submit`, {
            revision: 1,
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_STATEMENT_BLOCKED');
  });

  it('после пересчёта — версия 2: видно, у кого и на сколько изменился итог', async () => {
    await recalc(NOV, 'nov-2');
    await financier
      .post('/adwave-payroll/statements', { month: NOV })
      .expect(201);
    const changes = dataOf<{
      previousRevision: number;
      rows: {
        employeeId: string;
        change: string;
        before: string;
        after: string;
        delta: string;
      }[];
      delta: string;
    }>(
      await financier
        .get(`/adwave-payroll/statements/${november}/changes`)
        .expect(200),
    );
    // Качество 22 000 → 11 000 ₸ за период: 59 000 × 21 / 22
    expect(changes).toMatchObject({ previousRevision: 1, delta: '-10500' });
    expect(changes.rows).toEqual([
      expect.objectContaining({
        employeeId: target.employee.id,
        change: 'CHANGED',
        before: '66818',
        after: '56318',
        delta: '-10500',
      }),
    ]);
    expect(await statement(november)).toMatchObject({
      revision: 2,
      blockers: [],
      needsRecalculation: false,
    });
  });

  it('возврат на доработку — только с причиной; устаревшая версия отклоняется', async () => {
    await financier
      .post(`/adwave-payroll/statements/${november}/submit`, { revision: 2 })
      .expect(200);
    expect(
      errorOf(
        await approver
          .post(`/adwave-payroll/statements/${november}/return`, {
            revision: 2,
            reason: '  ',
          })
          .expect(400),
      ).code,
    ).toBe('VALIDATION_FAILED');
    await approver
      .post(`/adwave-payroll/statements/${november}/return`, {
        revision: 2,
        reason: 'Проверьте оценку DR.ZUB',
      })
      .expect(200);
    expect((await statement(november)).events[0]).toMatchObject({
      toStatus: 'DRAFT',
      reason: 'Проверьте оценку DR.ZUB',
    });
    await financier
      .post(`/adwave-payroll/statements/${november}/submit`, { revision: 2 })
      .expect(200);
    expect(
      errorOf(
        await approver
          .post(`/adwave-payroll/statements/${november}/approve`, {
            revision: 1,
            idempotencyKey: 'old',
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_STATEMENT_CONFLICT');
  });

  it('декабрь создан заранее: черновик расчёта и ведомости до закрытия ноября', async () => {
    const run = await recalc(DEC, 'dec-1');
    expect(await incoming(run.id, target.employee.id)).toBe('2682');
    await financier
      .post('/adwave-payroll/statements', { month: DEC })
      .expect(201);
  });

  it('утверждение целиком; повтор ключа — прежнее решение; утверждённый месяц не меняется', async () => {
    const approve = () =>
      approver
        .post(`/adwave-payroll/statements/${november}/approve`, {
          revision: 2,
          idempotencyKey: 'approve-nov',
        })
        .expect(200);
    await approve();
    await approve();
    const approved = await statement(november);
    expect(approved).toMatchObject({ status: 'APPROVED', actions: [] });
    expect(
      approved.events.filter((e) => e.toStatus === 'APPROVED'),
    ).toHaveLength(1);
    const state = dataOf<{ current: { version: number } | null }>(
      await financier.get(`/adwave-payroll/months/${NOV}`).expect(200),
    );
    expect(
      errorOf(
        await financier
          .post('/adwave-payroll/runs', {
            month: NOV,
            idempotencyKey: 'nov-3',
            expectedVersion: state.current?.version,
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_PAYROLL_MONTH_LOCKED');
  });

  it('закрыть может только право закрытия; закрытие переносит остаток DR.ZUB один раз', async () => {
    await approver
      .post(`/adwave-payroll/statements/${november}/close`, {
        revision: 2,
        idempotencyKey: 'close',
      })
      .expect(403);
    const close = () =>
      decider
        .post(`/adwave-payroll/statements/${november}/close`, {
          revision: 2,
          idempotencyKey: 'close-nov',
        })
        .expect(200);
    await close();
    await close();
    const closed = await statement(november, decider);
    expect(closed).toMatchObject({ status: 'CLOSED', carryoverCount: 2 });
    const carried = await t.prisma.adwavePayrollCarryover.findMany({
      where: { statementId: november, employeeId: target.employee.id },
    });
    expect(carried).toHaveLength(1);
    expect(carried[0]?.targetMonth.toISOString().slice(0, 10)).toBe(DEC);
    // Сумма декабрьского черновика совпала с переносом: пересчёт не требуется
    const dec = dataOf<{ statement: Statement | null }>(
      await financier
        .get(`/adwave-payroll/statements/months/${DEC}`)
        .expect(200),
    );
    expect(dec.statement?.needsRecalculation).toBe(false);
    expect(
      errorOf(
        await decider
          .post(`/adwave-payroll/statements/${november}/close`, {
            revision: 2,
            idempotencyKey: 'close-again',
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_STATEMENT_TRANSITION');
  });

  it('пересчёт декабря не удваивает перенесённый остаток', async () => {
    const run = await recalc(DEC, 'dec-2');
    expect(await incoming(run.id, target.employee.id)).toBe('2682');
    const again = await recalc(DEC, 'dec-3');
    expect(await incoming(again.id, target.employee.id)).toBe('2682');
  });

  it('позднее исправление: поправка в открытом декабре со ссылкой на ноябрь, ноябрь не меняется', async () => {
    const before = await statement(november, decider);
    expect(
      errorOf(
        await decider
          .post('/adwave-payroll/adjustments', {
            employeeId: target.employee.id,
            targetMonth: NOV,
            kind: 'ADJUSTMENT',
            amount: '5000',
            reason: 'Недоплата за ноябрь',
          })
          .expect(409),
      ).code,
    ).toBe('ADWAVE_PAYROLL_MONTH_LOCKED');
    await decider
      .post('/adwave-payroll/adjustments', {
        employeeId: target.employee.id,
        targetMonth: DEC,
        kind: 'ADJUSTMENT',
        amount: '5000',
        reason: 'Недоплата за ноябрь, строка DR.ZUB',
        sourceStatementId: november,
      })
      .expect(201);
    const after = await statement(november, decider);
    expect(after.totals).toEqual(before.totals);
  });

  it('Excel: итоговая ведомость, суммы совпадают с CRM; без права выгрузки — отказ', async () => {
    await financier
      .get(`/adwave-payroll/statements/${november}/export`)
      .expect(403);
    const response = await decider
      .get(`/adwave-payroll/statements/${november}/export`)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          done(null, Buffer.concat(chunks));
        });
      })
      .expect(200);
    expect(response.headers['content-disposition']).toContain(
      'AdWave_2026-11_v02_final.xlsx',
    );
    const files = unzipSync(new Uint8Array(response.body as Buffer));
    const summary = strFromU8(
      files['xl/worksheets/sheet1.xml'] ?? new Uint8Array(),
    );
    expect(summary).toContain('Итоговая ведомость');
    const totals = (await statement(november, decider)).totals;
    expect(summary).toContain(`<v>${totals?.preliminary ?? ''}</v>`);
    expect(Object.keys(files)).toEqual(
      expect.arrayContaining([
        'xl/worksheets/sheet2.xml',
        'xl/worksheets/sheet3.xml',
      ]),
    );
    // Скачивание статус не меняет
    expect((await statement(november, decider)).status).toBe('CLOSED');
  });

  it('исполнитель чужие суммы ведомости не получает', async () => {
    await target.api.get(`/adwave-payroll/statements/${november}`).expect(403);
  });
});
