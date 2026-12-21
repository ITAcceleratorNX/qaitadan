import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type {
  AdwaveRateResponse,
  Permission,
  TeamAssignmentResponse,
} from '../../shared/api/schema';
import { projectFixture, teamMemberFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { differs } from '../finance/adwave/TermDialog';
import { isShare } from './schema';

const project = projectFixture({
  rules: {
    requiresStrategySession: false,
    teamAssignmentMode: 'OPERATIONS_DIRECTOR',
    adwavePay: true,
  },
});
const member = (overrides: Partial<TeamAssignmentResponse> = {}) =>
  teamMemberFixture({
    projectId: project.id,
    employeeName: 'Таргетолог Аян',
    projectRoleId: 'r-target',
    roleCode: 'TARGETOLOGIST',
    roleName: 'Таргетолог',
    sharePercent: '60.0000',
    ...overrides,
  });
const rate = (overrides: Partial<AdwaveRateResponse>): AdwaveRateResponse => ({
  assignmentId: 'a-1',
  periodId: 'pp-1',
  periodStartsOn: '2026-01-01',
  periodEndsOn: '2099-12-31',
  status: 'FIXED',
  reason: null,
  date: '2026-12-01',
  source: 'EMPLOYEE_TERMS',
  employeeGrade: 'SENIOR',
  rateGrade: 'SENIOR',
  employeeTermId: 't-1',
  originAssignmentId: null,
  suggestedSchemeId: null,
  missing: [],
  parameters: null,
  fixedAt: '2026-12-01T09:00:00Z',
  ...overrides,
});

function open(permissions: Permission[]) {
  return renderWithProviders(<App />, {
    route: `/projects/list/${project.id}?tab=team`,
    session: sessionWith(['references.read', 'project.read', ...permissions]),
  });
}

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/references/project-roles`, () =>
      ok(page([{ id: 'r-target', code: 'TARGETOLOGIST', name: 'Таргетолог' }])),
    ),
    http.get(`${API}/projects/${project.id}`, () => ok(project)),
    http.get(`${API}/projects/${project.id}/assignments`, () =>
      ok(
        page([
          member(),
          member({
            id: 'a-2',
            employeeId: 'e-2',
            employeeName: 'Таргетолог Бота',
            sharePercent: '30.0000',
          }),
        ]),
      ),
    ),
    http.get(`${API}/projects/${project.id}/adwave-rates`, () =>
      ok([
        rate({ assignmentId: 'a-1' }),
        rate({
          assignmentId: 'a-2',
          status: 'NEEDS_CLARIFICATION',
          reason: 'NO_EMPLOYEE_TERMS',
          source: null,
          rateGrade: null,
          fixedAt: null,
        }),
      ]),
    ),
  );
});

describe('команда проекта AdWave', () => {
  it('доля, свободная доля и статус ставки; фильтр «Требует уточнения»', async () => {
    const user = userEvent.setup();
    open(['team.read', 'compensation.read', 'compensation.write']);
    const table = await screen.findByRole('region', {
      name: 'Участники проекта',
    });
    expect(await within(table).findByText('Условия закреплены')).toBeVisible();
    expect(within(table).getByText('60 %')).toBeVisible();
    expect(
      within(table).getByText('Нет условий сотрудника на дату'),
    ).toBeVisible();
    expect(screen.getByText('Таргетолог: свободно 10 %')).toBeVisible();
    await user.click(screen.getByLabelText('Только «Требует уточнения»'));
    expect(within(table).queryByText('Таргетолог Аян')).not.toBeInTheDocument();
    expect(within(table).getByText('Таргетолог Бота')).toBeVisible();
  });

  it('без compensation.read колонки «Финансы» нет, доля видна', async () => {
    open(['team.read']);
    expect(await screen.findByText('Таргетолог Аян')).toBeVisible();
    expect(screen.getByText('60 %')).toBeVisible();
    expect(
      screen.queryByRole('columnheader', { name: 'Финансы' }),
    ).not.toBeInTheDocument();
  });

  it('повторная проверка отправляется для назначения без ставки', async () => {
    let checked = '';
    server.use(
      http.post(
        `${API}/project-assignments/:id/adwave-rate/check`,
        ({ params }) => {
          checked = String(params.id);
          return ok([rate({ assignmentId: 'a-2' })]);
        },
      ),
    );
    const user = userEvent.setup();
    open(['team.read', 'compensation.read', 'compensation.write']);
    const row = (await screen.findByText('Таргетолог Бота')).closest('tr');
    if (!row) throw new Error('row');
    await user.click(
      within(row).getByRole('button', { name: 'Проверить повторно' }),
    );
    await vi.waitFor(() => {
      expect(checked).toBe('a-2');
    });
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Условия закреплены',
    );
  });

  it('повторная проверка без условий на дату участия объясняет, почему ставки нет', async () => {
    server.use(
      http.post(`${API}/project-assignments/:id/adwave-rate/check`, () =>
        ok([
          rate({
            assignmentId: 'a-2',
            status: 'NEEDS_CLARIFICATION',
            reason: 'NO_EMPLOYEE_TERMS',
            date: '2026-12-01',
          }),
        ]),
      ),
    );
    const user = userEvent.setup();
    open(['team.read', 'compensation.read', 'compensation.write']);
    const row = (await screen.findByText('Таргетолог Бота')).closest('tr');
    if (!row) throw new Error('row');
    await user.click(
      within(row).getByRole('button', { name: 'Проверить повторно' }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Всё ещё требует уточнения: нет условий сотрудника на дату \(01\.12\.2026\)/,
    );
  });

  it('передача отправляет долю, дату и ключ повтора', async () => {
    let body: Record<string, unknown> = {};
    server.use(
      http.get(`${API}/projects/${project.id}/candidates`, () =>
        ok(
          page([
            {
              employeeId: 'e-3',
              fullName: 'Таргетолог Ерлан',
              category: 'STAFF',
              position: null,
              activeProjects: 1,
              visibleProjects: [],
              inProject: false,
              maxActiveProjects: null,
            },
          ]),
        ),
      ),
      http.post(
        `${API}/project-assignments/a-1/transfer`,
        async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          return ok({ assignments: [], rateOriginAssignmentId: 'a-1' });
        },
      ),
    );
    const user = userEvent.setup();
    open(['team.read', 'project.team.write']);
    const row = (await screen.findByText('Таргетолог Аян')).closest('tr');
    if (!row) throw new Error('row');
    await user.click(within(row).getByRole('button', { name: 'Ещё действия' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Передать' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByLabelText(/Таргетолог Ерлан/));
    const share = within(dialog).getByLabelText(/Передаваемая доля/);
    await user.clear(share);
    await user.type(share, '30,5');
    await user.type(
      within(dialog).getByLabelText(/Причина передачи/),
      'Отпуск',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Передать' }));
    await screen.findByText('Проект передан');
    expect(body).toMatchObject({
      version: 2,
      employeeId: 'e-3',
      sharePercent: '30.5',
      comment: 'Отпуск',
    });
    expect(body.idempotencyKey).toEqual(expect.any(String));
  });
});

describe('правила долей и ручных правок', () => {
  it.each(['0', '100.0001', '101', '-5', '33.33333', 'abc'])(
    'доля %s отклоняется',
    (value) => {
      expect(isShare(value)).toBe(false);
    },
  );
  it.each(['0.0001', '50', '33,3333', '100.00'])(
    'доля %s принимается',
    (value) => {
      expect(isShare(value)).toBe(true);
    },
  );
  it('30000 и 30000.00 — не ручная правка; другое значение или состояние — правка', () => {
    const template = {
      code: 'FIXED',
      state: 'SET' as const,
      amount: '30000.00',
    };
    expect(differs({ ...template, amount: '30000' }, template)).toBe(false);
    expect(differs({ ...template, amount: '32000' }, template)).toBe(true);
    expect(
      differs({ code: 'FIXED', state: 'NEEDS_CLARIFICATION' }, template),
    ).toBe(true);
  });
});
