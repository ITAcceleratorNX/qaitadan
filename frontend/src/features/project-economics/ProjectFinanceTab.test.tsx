import { act, screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { PROJECTS_KEY } from '../projects/api';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const base = projectFixture({
  rules: {
    requiresStrategySession: false,
    teamAssignmentMode: 'TEAM_LEADS',
    adwavePay: true,
  },
});
const project = {
  ...base,
  latestPeriod: {
    id: 'per-1',
    projectId: base.id,
    seqNo: 1,
    startsOn: '2026-11-02',
    endsOn: '2026-12-01',
    status: 'ACTIVE',
    version: 1,
    items: [],
  },
};
const ACTUAL = {
  complete: true,
  reasons: [],
  fotApproved: '66818.18',
  fotPreliminary: '3181.82',
  salaryShare: '43000.00',
  fotTotal: '113000.00',
  fotKnown: '113000.00',
  taxAmount: '10500.00',
  adminShare: '82000.00',
  costTotal: '205500.00',
  margin: '144500.00',
  marginPct: '41.29',
};
const ADWAVE = {
  freshness: 'CURRENT',
  updatedAt: '2026-12-20T08:00:00Z',
  confirmed: false,
  runs: [{ runId: 'run-1', month: '2026-11-01', state: 'PRELIMINARY' }],
  checkSource: 'PERIOD_FACTS',
  profileSource: 'PLAN',
  parameterSetId: 'set-1',
  problems: [],
  refundKzt: null,
};
const ECONOMICS = {
  projectPeriodId: 'per-1',
  projectId: project.id,
  projectName: project.name,
  directionId: project.directionId,
  seqNo: 1,
  startsOn: '2026-11-02',
  endsOn: '2026-12-01',
  checkKzt: '350000.00',
  currency: 'KZT',
  plan: null,
  actual: ACTUAL,
  deviation: null,
  adwave: ADWAVE,
  breakdown: null,
  periodRevenueKzt: '350000.00',
};
const PART = {
  kind: 'PART',
  change: 'CHANGED',
  employeeId: 'e-1',
  employeeName: 'Таргетолог Оксана',
  assignmentId: 'a-1',
  roleName: 'Таргетолог',
  month: '2026-11-01',
  from: '2026-11-02',
  to: '2026-11-30',
  days: 21,
  periodDays: 22,
  sharePercent: '100',
  rateGrade: 'MIDDLE',
  fullAmount: '70000.00',
  components: [{ code: 'FIXED', amount: '30000.00', zeroReason: null }],
  salary: null,
  adjustment: null,
  carriedFrom: { statementId: 'st-1', month: '2026-11-01' },
  confirmed: true,
  runId: 'run-1',
  runVersion: 2,
  statementId: 'st-1',
  before: '60000.00',
  amount: '66818.18',
  delta: '6818.18',
};

function open(
  permissions: Permission[],
  economics: Record<string, unknown> = ECONOMICS,
) {
  const breakdown = vi.fn();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/projects/${project.id}`, () => ok(project)),
    http.get(`${API}/finance/project-economics`, () => ok(page([economics]))),
    http.get(`${API}/finance/project-economics/:id`, () => ok(economics)),
    http.get(`${API}/finance/project-economics/:id/breakdown`, () => {
      breakdown();
      return ok({
        ...page([PART]),
        total: '66818.18',
        totalDelta: '6818.18',
        complete: true,
      });
    }),
  );
  const view = renderWithProviders(<App />, {
    route: `/projects/list/${project.id}?tab=finance`,
    session: sessionWith(['references.read', 'project.read', ...permissions]),
  });
  return { breakdown, queryClient: view.queryClient };
}

describe('Проект → Финансы (AdWave)', () => {
  it('показатели сервера и расшифровка «было — стало» со ссылкой на перенос', async () => {
    open(['project.finance.read', 'accrual.basis.read']);
    const table = await screen.findByRole('region', {
      name: 'План и расчётный факт',
    });
    const margin = within(table).getByRole('row', { name: /^Маржа / });
    expect(margin).toHaveTextContent(/144\s500/);
    expect(screen.getByText('Актуально')).toBeVisible();

    const row = await screen.findByRole('row', {
      name: /Таргетолог Оксана/,
    });
    expect(row).toHaveTextContent(/60\s000/);
    expect(row).toHaveTextContent(/66\s818/);
    expect(row).toHaveTextContent('21 из 22 раб. дней');
    expect(within(row).getByRole('link')).toHaveAttribute(
      'href',
      '/finance/adwave-payroll?month=2026-11-01&tab=statements',
    );
  });

  it('неполный факт — «Не рассчитано» с причиной, а не ноль', async () => {
    open(['project.finance.read'], {
      ...ECONOMICS,
      actual: {
        ...ACTUAL,
        complete: false,
        reasons: ['SALARY_BASE_MISSING'],
        fotTotal: null,
        costTotal: null,
        margin: null,
        marginPct: null,
      },
      adwave: {
        ...ADWAVE,
        problems: [
          {
            code: 'SALARY_BASE_MISSING',
            month: '2026-11-01',
            issue: null,
            employeeId: null,
            employeeName: null,
          },
        ],
      },
    });
    const table = await screen.findByRole('region', {
      name: 'План и расчётный факт',
    });
    expect(
      within(table).getByRole('row', { name: /^Маржа / }),
    ).toHaveTextContent('Не рассчитано');
    expect(screen.getByText('Посчитано не всё')).toBeVisible();
    expect(screen.getByText(/условия оплаты AdWave/)).toBeVisible();
  });

  it('без права на основания расшифровка сотрудников не запрашивается', async () => {
    const { breakdown } = open(['project.finance.read']);
    await screen.findByRole('region', { name: 'План и расчётный факт' });
    expect(breakdown).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('region', { name: 'Расшифровка ФОТ' }),
    ).not.toBeInTheDocument();
  });

  it('без права на экономику вкладки «Финансы» нет', async () => {
    open([]);
    await screen.findByRole('tab', { name: 'Основное' });
    expect(
      screen.queryByRole('tab', { name: 'Финансы' }),
    ).not.toBeInTheDocument();
  });

  it('начисления обновляются: сообщение, затем «было → стало»', async () => {
    let state = 'CURRENT';
    let calls = 0;
    const { queryClient } = open(['project.finance.read']);
    server.use(
      http.get(`${API}/finance/project-economics/:id`, () => {
        calls += 1;
        if (state === 'UPDATING' && calls > 3) state = 'DONE';
        return ok({
          ...ECONOMICS,
          actual:
            state === 'DONE' ? { ...ACTUAL, fotTotal: '100000.00' } : ACTUAL,
          adwave: {
            ...ADWAVE,
            freshness: state === 'UPDATING' ? 'UPDATING' : 'CURRENT',
          },
        });
      }),
    );
    await screen.findByRole('region', { name: 'План и расчётный факт' });
    state = 'UPDATING';
    calls = 0;
    // Так карточку перечитывает любое сохранение
    await act(() => queryClient.invalidateQueries({ queryKey: PROJECTS_KEY }));
    expect(
      await screen.findByText(/Начисления обновляются/, undefined, {
        timeout: 5_000,
      }),
    ).toBeVisible();
    expect(
      await screen.findByText(/ФОТ: 113\s000.* → 100\s000/, undefined, {
        timeout: 9_000,
      }),
    ).toBeVisible();
  }, 20_000);
});
