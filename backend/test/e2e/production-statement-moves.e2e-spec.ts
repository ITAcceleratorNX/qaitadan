import { randomUUID } from 'node:crypto';
import { INITIAL_PAYROLL_RULES } from '../../src/modules/finance/domain/payroll-rules';
import { PayrollRefresher } from '../../src/modules/finance/application/production-payroll/payroll-refresher';
import { type TestApp, createTestApp } from '../support/app';
import { SettableClock } from '../support/clock';
import { dataOf, errorOf } from '../support/http';
import {
  STATEMENTS,
  type StatementStand,
  type StatementView,
  statementStand,
} from '../support/payroll-statements';
import { DECEMBER } from '../support/production-payroll';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

/** ТЗ 3.3 §3: отправка, возврат, автоматический возврат и запреты на решения. */
describe('Ведомость Production: проверка (e2e)', () => {
  let t: TestApp;
  let s: StatementStand;
  let clock: SettableClock;
  let minute = 0;
  beforeAll(async () => {
    clock = new SettableClock(new Date('2026-12-01T05:00:00Z'));
    t = await createTestApp({ clock });
    s = await statementStand(t);
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(() => {
    tick();
  });
  /** Записи истории различаются временем. */
  const tick = () => {
    minute += 1;
    clock.set(new Date(Date.UTC(2026, 11, 1, 5, minute)).toISOString());
  };

  /** Ставка 80 000 ₸ по выполнению плана: 9 роликов из 12 — 60 000 ₸. */
  const editor = async () => {
    const project = await s.project();
    const worker = await s.person();
    await s.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '80000.00',
      payPercentSource: 'PLAN_COMPLETION',
    });
    await s.join(project, worker, '12');
    await s.accept(project, worker, '9');
    return { project, worker };
  };
  /** Черновик из действующих данных: прошлый тест мог оставить ведомость на проверке. */
  const draft = async () => {
    const { statement } = await s.month();
    if (statement?.status === 'ON_REVIEW') await s.move(statement.id, 'return');
    return s.compose();
  };

  it('возврат без причины отклонён; с причиной — черновик, повтор запроса записи не добавляет', async () => {
    await editor();
    const { id, revision } = await draft();
    tick();
    expect(await s.move(id, 'submit')).toMatchObject({
      status: 'ON_REVIEW',
      revision,
      allowedActions: [],
    });
    expect((await s.decide(id, 'return', { comment: '  ' })).status).toBe(400);
    expect((await s.decide(id, 'return', { comment: null })).status).toBe(400);

    tick();
    const request = {
      idempotencyKey: randomUUID(),
      version: (await s.read<StatementView>(id)).version,
      comment: 'Уточните ставку монтажёра',
    };
    for (let repeat = 0; repeat < 2; repeat += 1)
      expect(
        dataOf<StatementView>(await s.decide(id, 'return', request)),
      ).toMatchObject({ status: 'DRAFT', revision });
    expect((await s.events(id)).slice(0, 2)).toMatchObject([
      {
        action: 'RETURNED',
        fromStatus: 'ON_REVIEW',
        toStatus: 'DRAFT',
        reason: 'Уточните ставку монтажёра',
      },
      { action: 'SUBMITTED', fromStatus: 'DRAFT', toStatus: 'ON_REVIEW' },
    ]);
    const reused = await s.decide(id, 'return', {
      ...request,
      comment: 'Другая причина',
    });
    expect(errorOf(reused).code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('60 000 → 66 666,67 ₸ во время проверки: ведомость сама вернулась в черновик с разницей', async () => {
    const f = await editor();
    const { id } = await draft();
    await s.move(id, 'submit');
    await s.accept(f.project, f.worker, '1');
    tick();
    await t.app.get(PayrollRefresher).drain();
    const view = await s.read<StatementView>(id);
    expect(view).toMatchObject({
      status: 'DRAFT',
      isCurrent: false,
      update: { changedCount: 1, difference: '6666.67' },
    });
    expect((await s.events(id))[0]).toMatchObject({
      action: 'OUTDATED',
      fromStatus: 'ON_REVIEW',
      toStatus: 'DRAFT',
      reason:
        'Изменились исходные данные: строк — 1, к выплате +6\u00a0666,67 ₸',
    });
    const refreshed = await s.form();
    expect(refreshed.revision).toBe(view.revision + 1);
    // Правка без влияния на ведомость проверку не прерывает
    await s.move(id, 'submit');
    await t.app.get(PayrollRefresher).sweep();
    expect((await s.read<StatementView>(id)).status).toBe('ON_REVIEW');
  });

  it('утвердить устаревшие суммы нельзя, даже если очередь правок не разобрана', async () => {
    const f = await editor();
    const { id } = await draft();
    // Отправка тоже сверяет данные: черновик остаётся черновиком
    await s.accept(f.project, f.worker, '1');
    const early = await s.decide(id, 'submit');
    expect(early.status).toBe(409);
    expect(errorOf(early).code).toBe('PAYROLL_STATEMENT_OUTDATED');
    await s.form();
    await s.move(id, 'submit');
    await s.accept(f.project, f.worker, '1');
    tick();
    const late = await s.decide(id, 'approve');
    expect(late.status).toBe(409);
    expect(errorOf(late).code).toBe('PAYROLL_STATEMENT_OUTDATED');
    expect(await s.read<StatementView>(id)).toMatchObject({
      status: 'DRAFT',
      update: { difference: '6666.66' },
    });
    expect(
      await t.prisma.accrual.count({ where: { status: 'APPROVED' } }),
    ).toBe(0);
  });

  it('неизвестная ставка не даёт отправить; другой статус и чужая версия — конфликт', async () => {
    const [project, worker] = [await s.project(), await s.person()];
    await s.join(project, worker);
    const { id, version } = await draft();
    const blocked = await s.decide(id, 'submit');
    expect(blocked.status).toBe(409);
    expect(errorOf(blocked)).toMatchObject({
      code: 'PAYROLL_STATEMENT_BLOCKED',
      details: { blockers: ['HAS_GAPS'] },
    });
    for (const move of ['approve', 'return'] as const)
      expect(errorOf(await s.decide(id, move)).code).toBe(
        'PAYROLL_STATEMENT_TRANSITION',
      );
    const stale = await s.decide(id, 'submit', { version: version + 1 });
    expect(errorOf(stale).code).toBe('CONCURRENT_MODIFICATION');
    await s.term(worker, { scheme: 'PER_PROJECT', perProjectAmount: '500.00' });
    await draft();
    expect((await s.move(id, 'submit')).status).toBe('ON_REVIEW');
  });

  it('каждое решение — отдельное право', async () => {
    const { id } = await draft();
    const returner = (await s.decider('payroll_statement_return')).api;
    const reader = (await s.decider()).api;
    expect((await s.decide(id, 'submit', {}, reader)).status).toBe(403);
    expect((await s.decide(id, 'submit', {}, s.approver.api)).status).toBe(403);
    await s.move(id, 'submit');
    // Финансист по умолчанию отправляет, но не возвращает и не утверждает
    for (const move of ['return', 'approve'] as const)
      expect((await s.decide(id, move, {}, s.financier.api)).status).toBe(403);
    expect((await s.decide(id, 'approve', {}, returner)).status).toBe(403);
    expect(
      dataOf<StatementView>(
        await returner.get(`${STATEMENTS}/${id}`).expect(200),
      ).allowedActions,
    ).toEqual(['RETURN']);
    expect((await s.decide(id, 'return', {}, returner)).status).toBe(200);
    await s.approver.api
      .post(`${STATEMENTS}/${randomUUID()}/approve`, {
        version: 1,
        idempotencyKey: randomUUID(),
      })
      .expect(404);
  });

  it('правило направления запрещает утверждать ведомость со своей строкой', async () => {
    const f = await editor();
    const ceo = (await salesActor(t, [Role.CEO])).api;
    const rules = '/finance/payroll-rules';
    const { id: rulesId, version } = dataOf<{ id: string; version: number }>(
      await ceo
        .post(rules, {
          directionId: s.directionId,
          effectiveMonth: DECEMBER,
          rules: { ...INITIAL_PAYROLL_RULES, statementSelfApproval: false },
          reason: 'Утверждает другой',
          idempotencyKey: randomUUID(),
        })
        .expect(201),
    );
    await ceo
      .post(`${rules}/${rulesId}/publish`, {
        version,
        reason: 'Приказ',
        idempotencyKey: randomUUID(),
      })
      .expect(200);
    const { id } = await draft();
    await s.move(id, 'submit');
    await t.prisma.employee.update({
      where: { id: f.worker.employee.id },
      data: { userId: s.approver.session.user.id },
    });
    const view = dataOf<StatementView>(
      await s.approver.api.get(`${STATEMENTS}/${id}`).expect(200),
    );
    expect(view).toMatchObject({
      isSelfApprovalForbidden: true,
      allowedActions: ['RETURN'],
    });
    const refused = await s.decide(id, 'approve');
    expect(refused.status).toBe(409);
    expect(errorOf(refused).code).toBe('PAYROLL_STATEMENT_SELF_APPROVAL');
    const other = await s.decider('accrual_calculation', 'accrual_approval');
    expect((await s.decide(id, 'approve', {}, other.api)).status).toBe(200);
  });
});
