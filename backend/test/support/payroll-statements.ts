import { randomUUID } from 'node:crypto';
import type { TestApp } from './app';
import { type ApiClient, dataOf } from './http';
import { DECEMBER, payrollStand } from './production-payroll';
import { createRole, loginWithRole } from './role-settings';
import { Role } from './roles';
import { salesActor } from './sales';

export const NOVEMBER = '2026-11-01';
export const STATEMENTS = '/finance/production-payroll/statements';

interface GroupView {
  readonly recipientCount: number;
  readonly accrued: string;
  readonly incoming: string;
  readonly payable: string;
  readonly future: string;
}
export interface StatementView {
  readonly id: string;
  readonly status: string;
  readonly revision: number;
  readonly version: number;
  readonly run: { readonly id: string; readonly versionNo: number };
  readonly totals: {
    readonly employees: GroupView;
    readonly partners: GroupView;
    readonly issueCount: number;
    readonly undecidedCount: number;
    readonly awaitingCount: number;
    readonly separateCount: number;
  };
  readonly isCurrent: boolean;
  readonly update: {
    readonly runId: string;
    readonly changedCount: number;
    readonly difference: string;
  } | null;
  readonly blockers: string[];
  readonly discrepancies: {
    readonly count: number;
    readonly unresolvedCount: number;
    readonly difference: string;
  };
  readonly mismatches: { readonly key: string; readonly reason: string }[];
  readonly isMonthOver: boolean;
  readonly isSelfApprovalForbidden: boolean;
  readonly allowedActions: string[];
  readonly approvedByName: string | null;
}
export interface StatementEventView {
  readonly action: string;
  readonly revision: number;
  readonly fromStatus: string | null;
  readonly toStatus: string;
  readonly reason: string | null;
}
export interface StatementMonthView {
  readonly run: { readonly id: string; readonly versionNo: number } | null;
  readonly canForm: boolean;
  readonly periodStatus: string;
  readonly statement: StatementView | null;
}
export interface StatementRecipientView extends Omit<
  GroupView,
  'recipientCount'
> {
  readonly employeeId: string;
  readonly employeeName: string;
  readonly recipientType: string;
  readonly salary: string;
  readonly projectRate: string;
  readonly pieces: string;
  readonly issueCount: number;
  readonly separateCount: number;
}
export interface StatementLineView {
  readonly key: string;
  readonly section: string;
  readonly kind: string;
  readonly state: string;
  readonly workMonth: string;
  readonly amount: string | null;
  readonly accrualId: string | null;
  readonly gaps: string[];
  readonly recipient: { readonly id: string };
  readonly project: { readonly id: string } | null;
  readonly salaryDirection: { readonly id: string } | null;
  readonly carryover: {
    readonly sourceMonth: string;
    readonly amount: string;
    readonly isAmountFixed: boolean;
  } | null;
}
export interface StatementRemainderView {
  readonly key: string;
  readonly state: string;
  readonly targetMonth: string;
  readonly amount: string;
  readonly isAmountFixed: boolean;
  readonly difference: string;
  readonly target: {
    readonly statementId: string;
    readonly status: string;
  } | null;
}
export interface StatementDiscrepancyView {
  readonly key: string;
  readonly reason: string;
  readonly workMonth: string;
  readonly approved: string;
  readonly calculated: string | null;
  readonly corrected: string;
  readonly difference: string | null;
  readonly correctionMonth: string;
  readonly canCorrect: boolean;
  readonly candidates: { readonly id: string }[];
}
export interface PageView<T> {
  readonly items: T[];
  readonly meta: { readonly total: number };
}

/** Ещё одно направление с правилами Production: в тестовой базе такое только одно. */
export async function secondProduction(t: TestApp) {
  const sample = await t.prisma.direction.findUniqueOrThrow({
    where: { id: t.directions.QAITADAN },
  });
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  return t.prisma.direction.create({
    data: {
      ...sample,
      id: randomUUID(),
      code: `SECOND_${suffix}`,
      name: `Второе направление ${suffix}`,
      contractNumberPrefix: `S${suffix}`,
    },
  });
}

/** Стенд расчёта и действия с ведомостью месяца через API. */
export async function statementStand(t: TestApp) {
  const payroll = await payrollStand(t);
  const { directionId, financier } = payroll;
  const ceo = (await salesActor(t, [Role.CEO])).api;

  const month = async (of = DECEMBER, api: ApiClient = financier.api) =>
    dataOf<StatementMonthView>(
      await api
        .get(`${STATEMENTS}/months/${of}?directionId=${directionId}`)
        .expect(200),
    );
  /** Запрос формирования: по умолчанию — из того, что сейчас на экране. */
  const request = async (
    overrides: object = {},
    api: ApiClient = financier.api,
  ) => {
    const of = 'month' in overrides ? String(overrides.month) : DECEMBER;
    const { run, statement } = await month(of);
    return api.post(STATEMENTS, {
      directionId,
      month: of,
      runId: run?.id ?? randomUUID(),
      expectedRevision: statement?.revision ?? null,
      idempotencyKey: randomUUID(),
      ...overrides,
    });
  };
  const form = async (overrides: object = {}) => {
    const response = await request(overrides);
    expect(response.status).toBe(201);
    return dataOf<StatementView>(response);
  };
  /** Рассчитать месяц и собрать из него ведомость. */
  const compose = async (of = DECEMBER) => {
    await payroll.calculate({ month: of });
    return form({ month: of });
  };
  const read = async <T>(
    id: string,
    path = '',
    query: Record<string, string> = {},
    api: ApiClient = financier.api,
  ) =>
    dataOf<T>(
      await api
        .get(
          `${STATEMENTS}/${id}${path}?${new URLSearchParams(query).toString()}`,
        )
        .expect(200),
    );
  const lines = async (id: string, query: Record<string, string> = {}) =>
    (await read<PageView<StatementLineView>>(id, '/lines', query)).items;

  /** Роль с решениями по ведомости: по умолчанию утверждение никому не выдано. */
  const decider = async (...resources: string[]) => {
    const { id } = await createRole(ceo, {
      grants: [
        { resource: 'accruals', level: 'BASIS', scope: 'ALL' },
        ...resources.map((resource) => ({
          resource,
          level: 'ALLOWED',
          scope: 'ALL',
        })),
      ],
    });
    return loginWithRole(t, id);
  };
  const approver = await decider(
    'accrual_calculation',
    'accrual_approval',
    'accrual_period_close',
    'payroll_statement_return',
  );
  type Move = 'submit' | 'return' | 'approve' | 'close';
  /** Решение по ведомости: по умолчанию — от того, кому оно положено, и по текущей версии. */
  const decide = async (
    id: string,
    move: Move,
    body: object = {},
    api: ApiClient = move === 'submit' ? financier.api : approver.api,
  ) =>
    api.post(`${STATEMENTS}/${id}/${move}`, {
      version: (
        await t.prisma.payrollStatement.findUniqueOrThrow({ where: { id } })
      ).version,
      idempotencyKey: randomUUID(),
      ...(move === 'return' ? { comment: 'Проверьте ставку' } : {}),
      ...body,
    });
  const move = async (id: string, ...steps: Move[]) => {
    let view: StatementView | undefined;
    for (const step of steps) {
      const response = await decide(id, step);
      if (response.status !== 200)
        throw new Error(`${step}: ${JSON.stringify(response.body)}`);
      view = dataOf<StatementView>(response);
    }
    if (!view) throw new Error('No steps');
    return view;
  };

  const events = async (id: string) =>
    (await read<PageView<StatementEventView>>(id, '/events')).items;
  const remainders = async (id: string) =>
    (await read<PageView<StatementRemainderView>>(id, '/carryovers')).items;

  const discrepancies = async (id: string, api: ApiClient = financier.api) =>
    (
      await read<PageView<StatementDiscrepancyView>>(
        id,
        '/discrepancies',
        {},
        api,
      )
    ).items;
  /** Ручной процент участия: сумма утверждённого месяца меняется задним числом. */
  const setPercent = async (
    { project, assignment }: Awaited<ReturnType<typeof twoMonthRate>>,
    percent: string,
  ) => {
    const { version } = await t.prisma.projectAssignment.findUniqueOrThrow({
      where: { id: assignment.id },
    });
    await payroll.ops
      .put(`/project-assignments/${assignment.id}/pay-percent`, {
        version,
        projectPeriodId: project.period.id,
        source: 'MANUAL',
        percent,
        reason: 'Согласовано',
        idempotencyKey: randomUUID(),
      })
      .expect(200);
  };

  /** Доли периода считаются только по подтверждённым месяцам. */
  const confirmCalendar = async () => {
    for (const day of [NOVEMBER, DECEMBER])
      await ceo.post(`/finance/calendar/months/${day}/confirm`).expect(200);
  };
  /**
   * Пример ТЗ 3.3 §4: 90 000 ₸ за договорный период с 13 ноября по 10 декабря — 12 и 8 рабочих
   * дней, то есть 54 000 и 36 000 ₸.
   */
  const twoMonthRate = async (fields: object = {}) => {
    const [project, worker] = [await payroll.project(), await payroll.person()];
    await payroll.movePeriod(project, '2026-11-13', '2026-12-10');
    await payroll.term(worker, {
      scheme: 'PER_PROJECT',
      perProjectAmount: '90000.00',
      rateBasis: 'CONTRACT_PERIOD',
      validFrom: '2026-11-13',
      ...fields,
    });
    const assignment = await payroll.join(
      project,
      worker,
      undefined,
      '2026-11-13',
    );
    return { project, worker, assignment };
  };

  return {
    ...payroll,
    ceo,
    /** Строки версии расчёта 3.2 по получателю. */
    runLines: payroll.lines,
    month,
    events,
    remainders,
    discrepancies,
    setPercent,
    confirmCalendar,
    twoMonthRate,
    request,
    form,
    compose,
    read,
    lines,
    decider,
    approver,
    decide,
    move,
  };
}
export type StatementStand = Awaited<ReturnType<typeof statementStand>>;
