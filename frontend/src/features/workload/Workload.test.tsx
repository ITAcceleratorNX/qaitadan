import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type {
  EmployeeWorkloadResponse,
  Permission,
  WorkloadSummaryResponse,
} from '../../shared/api/schema';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { REEL_UNIT, TASK_ENUMS, taskFixture } from '../../test/task';

const summary: WorkloadSummaryResponse = {
  employeeId: 'e-editor',
  fullName: 'Монтажёр Ерлан',
  activeProjects: 1,
  norms: [
    {
      metric: 'MAX_ACTIVE_PROJECTS',
      specializationId: 'spec-editor',
      directionId: 'd-1',
      workUnitId: null,
      actual: '1',
      norm: { value: null, minValue: '2', maxValue: '3' },
      status: 'UNDER_NORM',
    },
  ],
  status: 'UNDER_NORM',
  payrollReadiness: 'NEEDS_CLARIFICATION',
};

const employee: EmployeeWorkloadResponse = {
  employeeId: 'e-editor',
  fullName: 'Монтажёр Ерлан',
  date: '2026-12-02',
  activeProjects: 1,
  projects: [
    {
      projectId: 'p-1',
      projectName: 'SMM для «Тест-Маркета»',
      directionId: 'd-1',
      roles: ['EDITOR'],
      period: { id: 'period-1', startsOn: '2026-12-01', endsOn: '2026-12-31' },
      linked: true,
      payrollReadiness: 'NEEDS_CLARIFICATION',
      items: [
        {
          assignmentId: 'a-editor',
          scopeItemId: 'item-reels',
          itemName: 'Reels',
          workUnitId: 'wu-reel',
          contractPlan: '10',
          allocated: '10',
          accepted: '2',
          reserved: '2',
          executionRemainder: '8',
          completionPercent: '20',
        },
      ],
    },
  ],
  units: [
    {
      metric: 'UNITS_PER_MONTH',
      specializationId: 'spec-editor',
      directionId: 'd-1',
      workUnitId: 'wu-reel',
      planned: '10',
      accepted: '2',
      completionPercent: '20',
      norm: null,
      status: 'NOT_SET',
    },
  ],
  norms: summary.norms,
  status: 'UNDER_NORM',
};

const sessionOf = (permissions: Permission[]) =>
  sessionWith(['references.read', ...permissions]);

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([REEL_UNIT]))),
    http.get(`${API}/references/enums`, () => ok(TASK_ENUMS)),
    http.get(`${API}/specializations`, () =>
      ok(page([{ id: 'spec-editor', name: 'Монтажёр' }])),
    ),
  );
});

describe('загрузка', () => {
  it('команда: проекты против норматива на дату, переход в загрузку сотрудника', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/workload`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([summary]));
      }),
    );
    renderWithProviders(<App />, {
      route: '/team/workload',
      session: sessionOf(['workload.read', 'employees.read']),
    });
    const link = await screen.findByRole('link', { name: 'Монтажёр Ерлан' });
    expect(link).toHaveAttribute(
      'href',
      '/team/employees/e-editor?tab=workload',
    );
    const row = link.closest('tr');
    if (!row) throw new Error('Строки нет');
    expect(within(row).getByText(/Монтажёр 2–3 · сейчас 1/)).toBeVisible();
    expect(within(row).getAllByText('Ниже нормы')).toHaveLength(2);
    expect(queries.at(-1)?.get('date')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('фильтр «Требует уточнения» отбирает на сервере и сбрасывается', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/workload`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([summary]));
      }),
    );
    const { user } = renderWithProviders(<App />, {
      route: '/team/workload',
      session: sessionOf(['workload.read', 'employees.read']),
    });
    await screen.findByRole('link', { name: 'Монтажёр Ерлан' });
    expect(queries.at(-1)?.has('needsClarification')).toBe(false);
    await user.click(
      screen.getByRole('checkbox', { name: 'Требует уточнения' }),
    );
    await vi.waitFor(() => {
      expect(queries.at(-1)?.get('needsClarification')).toBe('true');
    });
    await user.click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(
      screen.getByRole('checkbox', { name: 'Требует уточнения' }),
    ).not.toBeChecked();
  });

  it('сотрудник: план, принято, в работе, остаток и процент по единице; без норматива — «не задан»', async () => {
    server.use(
      http.get(`${API}/employees/e-editor`, () =>
        ok({
          id: 'e-editor',
          fullName: 'Монтажёр Ерлан',
          category: 'FREELANCER',
          isOrganization: false,
          isActive: true,
          anonymizedAt: null,
          managerUser: null,
          specializations: [],
          directions: [],
          version: 1,
        }),
      ),
      http.get(`${API}/workload/employees/e-editor`, () => ok(employee)),
    );
    renderWithProviders(<App />, {
      route: '/team/employees/e-editor?tab=workload',
      session: sessionOf(['workload.read', 'employees.read']),
    });
    const items = await screen.findByRole('region', {
      name: 'Объёмы: SMM для «Тест-Маркета»',
    });
    const cells = within(items)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect(cells).toEqual(['Reelsролик', '10', '2', '2', '8', '20%']);
    const units = screen.getByRole('region', {
      name: 'План и факт по единицам',
    });
    expect(within(units).getByText('Норматив не задан')).toBeVisible();
    expect(document.body.textContent).not.toMatch(/₸|ставк|марж/i);
    expect(
      within(
        screen.getByRole('region', { name: 'SMM для «Тест-Маркета»' }),
      ).getByRole('link', { name: /Период/ }),
    ).toHaveAttribute('href', '/projects/list/p-1?tab=scope&period=period-1');
    // Неполнота видна без сумм и ведёт в команду того же периода
    expect(
      screen.getByRole('link', { name: 'Требует уточнения' }),
    ).toHaveAttribute('href', '/projects/list/p-1?tab=team&period=period-1');
  });

  it('сотрудник: проект, который читатель не может открыть, — без ссылки', async () => {
    server.use(
      http.get(`${API}/employees/e-editor`, () =>
        ok({
          id: 'e-editor',
          fullName: 'Монтажёр Ерлан',
          category: 'FREELANCER',
          isOrganization: false,
          isActive: true,
          anonymizedAt: null,
          managerUser: null,
          specializations: [],
          directions: [],
          version: 1,
        }),
      ),
      http.get(`${API}/workload/employees/e-editor`, () =>
        ok({
          ...employee,
          projects: employee.projects.map((p) => ({ ...p, linked: false })),
        }),
      ),
    );
    renderWithProviders(<App />, {
      route: '/team/employees/e-editor?tab=workload',
      session: sessionOf(['workload.read', 'employees.read']),
    });
    const project = await screen.findByRole('region', {
      name: 'SMM для «Тест-Маркета»',
    });
    expect(within(project).getByText(/Период/)).toBeVisible();
    expect(within(project).queryByRole('link')).not.toBeInTheDocument();
  });
});

describe('карточка проекта', () => {
  const project = projectFixture({ status: 'ACTIVE' });
  beforeEach(() => {
    server.use(
      http.get(`${API}/projects/${project.id}`, () => ok(project)),
      http.get(`${API}/projects`, () => ok(page([project]))),
    );
  });

  it('вкладка «Задачи»: задачи проекта по сроку, постановка — по праву', async () => {
    const queries: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/tasks`, ({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return ok(page([taskFixture()]));
      }),
    );
    renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=tasks`,
      session: sessionOf(['project.read', 'task.read', 'task.create']),
    });
    expect(
      await screen.findByRole('link', { name: 'Смонтировать 2 ролика' }),
    ).toBeVisible();
    expect(queries.at(-1)?.get('projectId')).toBe(project.id);
    expect(
      screen.getByRole('button', { name: 'Поставить задачу' }),
    ).toBeVisible();
  });

  it('«Объёмы»: строки по исполнителям с резервом и свободным остатком', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/scope-items`, () => ok([])),
      http.get(`${API}/projects/${project.id}/volumes`, () =>
        ok([
          {
            scopeItemId: 'item-reels',
            itemName: 'Reels',
            workUnitId: 'wu-reel',
            assignmentId: 'a-editor',
            employeeId: 'e-editor',
            employeeName: 'Монтажёр Ерлан',
            active: true,
            contractPlan: '10',
            allocated: '10',
            sharePercent: '100',
            accepted: '2',
            reserved: '2',
            executionRemainder: '8',
            available: '6',
            completionPercent: '20',
          },
        ]),
      ),
    );
    renderWithProviders(<App />, {
      route: `/projects/list/${project.id}?tab=scope`,
      session: sessionOf(['project.read', 'project.scope.read']),
    });
    const table = await screen.findByRole('region', {
      name: 'Объёмы по исполнителям',
    });
    const row = (await within(table).findByText('Монтажёр Ерлан')).closest(
      'tr',
    );
    if (!row) throw new Error('Строки нет');
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual([
      'Монтажёр Ерлан',
      'Reelsролик',
      '10',
      '100%',
      '2',
      '2',
      '8',
      '6',
      '20%',
    ]);
  });
});
