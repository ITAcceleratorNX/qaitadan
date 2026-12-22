import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type { Permission } from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import type { Economics, EconomicsDetail } from './api';

const ENUMS = {
  accrualKind: [{ code: 'PROJECT_RATE', labelRu: 'Проектная ставка' }],
  accrualStatus: [{ code: 'APPROVED', labelRu: 'Подтверждено' }],
};

const PLAN = {
  calculationId: 'calc-1',
  checkAmount: '1200000.00',
  fotTotal: '780000.00',
  taxAmount: '36000.00',
  adminShare: '82000.00',
  costTotal: '898000.00',
  margin: '302250.00',
  marginPct: '0.2518750000',
  profile: {
    taxRate: '0.03',
    plannedProjectsCount: '5',
    avgAgencyCheck: '2560000.00',
    adminExpensesTotal: '4400000.00',
  },
};

const CALCULATED: Economics = {
  projectPeriodId: 'pp-1',
  projectId: 'prj-1',
  projectName: 'Проект Альфа',
  directionId: 'dir-1',
  seqNo: 1,
  startsOn: '2026-10-01',
  endsOn: '2026-10-31',
  plan: PLAN,
  checkKzt: '1200000.00',
  actual: {
    status: 'CALCULATED',
    fotApproved: '702500.00',
    fotPreliminary: '0.00',
    salaryShare: '100000.00',
    fotTotal: '802500.00',
    taxAmount: '36000.00',
    adminShare: '82000.00',
    costTotal: '920500.00',
    margin: '279750.00',
    marginPct: '0.2331250000',
  },
  deviation: {
    fotTotal: '22500.00',
    taxAmount: '0.00',
    adminShare: '0.00',
    costTotal: '22500.00',
    margin: '-22500.00',
    marginPoints: '-1.88',
  },
  currency: 'KZT',
  adwave: null,
};

const MISSING: Economics = {
  ...CALCULATED,
  projectPeriodId: 'pp-2',
  projectName: 'Проект Бета',
  checkKzt: null,
  actual: { status: 'NOT_CALCULATED', reasons: ['CHECK_MISSING'] },
  deviation: null,
};

const DETAIL: EconomicsDetail = {
  ...CALCULATED,
  fot: [
    {
      employeeId: 'emp-1',
      employeeName: 'Сотрудник Первый',
      kind: 'PROJECT_RATE',
      status: 'APPROVED',
      count: 1,
      amountKzt: '702500.00',
    },
  ],
  salaryShares: [
    {
      employeeId: 'emp-2',
      employeeName: 'Сотрудник Второй',
      month: '2026-10-01',
      salaryKzt: '500000.00',
      plannedProjects: 5,
    },
  ],
};

function setup(
  permissions: Permission[],
  detail: EconomicsDetail = CALCULATED,
) {
  const lists: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/references/directions`, () =>
      ok(
        page([
          {
            id: 'dir-1',
            code: 'ADWAVE',
            name: 'Adwave',
            isActive: true,
            color: null,
          },
        ]),
      ),
    ),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/finance/project-economics/:id`, () => ok(detail)),
    http.get(`${API}/finance/project-economics`, ({ request }) => {
      lists.push(new URL(request.url).searchParams);
      return ok(page([CALCULATED, MISSING]));
    }),
  );
  const view = renderWithProviders(<App />, {
    route: '/finance/economics',
    session: sessionWith([
      'references.read',
      'project.finance.read',
      ...permissions,
    ]),
  });
  return { ...view, lists };
}

describe('экономика проектов', () => {
  it('план, факт и отклонение; без данных — причина, а не ноль', async () => {
    const { user, lists } = setup([]);
    const table = await screen.findByRole('region', {
      name: 'Экономика проектов',
    });
    const alpha = within(table).getByRole('row', { name: /Проект Альфа/ });
    expect(within(alpha).getByText(/302\s250/)).toBeVisible();
    expect(within(alpha).getByText(/279\s750/)).toBeVisible();
    expect(within(alpha).getByText(/−22\s500/)).toBeVisible();
    expect(within(alpha).getByText('По подтверждённым')).toBeVisible();
    const beta = within(table).getByRole('row', { name: /Проект Бета/ });
    expect(within(beta).getByText('нет суммы договора')).toBeVisible();
    expect(within(beta).getByText('Не рассчитано')).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Направление' }));
    await user.click(await screen.findByRole('option', { name: 'Adwave' }));
    await vi.waitFor(() => {
      expect(lists.at(-1)?.get('directionId')).toBe('dir-1');
    });
  });

  it('детализация без права на основания — без разбивки ФОТ', async () => {
    const { user } = setup([]);
    const row = await screen.findByRole('row', { name: /Проект Альфа/ });
    await user.click(within(row).getByRole('button', { name: 'Подробнее' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Проект Альфа, период 1',
    });
    expect(await within(dialog).findByText(/25,2 %/)).toBeVisible();
    expect(within(dialog).getByText(/23,3 %/)).toBeVisible();
    expect(
      within(dialog).queryByRole('region', { name: 'ФОТ по сотрудникам' }),
    ).not.toBeInTheDocument();
  });

  it('с правом на основания — ФОТ и доля окладов по людям', async () => {
    const { user } = setup(['accrual.basis.read'], DETAIL);
    const row = await screen.findByRole('row', { name: /Проект Альфа/ });
    await user.click(within(row).getByRole('button', { name: 'Подробнее' }));
    const fot = await screen.findByRole('region', {
      name: 'ФОТ по сотрудникам',
    });
    expect(within(fot).getByText('Сотрудник Первый')).toBeVisible();
    const shares = screen.getByRole('region', { name: 'Доля окладов' });
    expect(within(shares).getByText('Сотрудник Второй')).toBeVisible();
    expect(within(shares).getByText(/500\s000/)).toBeVisible();
  });
});
