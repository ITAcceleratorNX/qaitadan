import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type {
  Permission,
  TeamAssignmentResponse,
} from '../../shared/api/schema';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const project = projectFixture();
const member = (
  overrides: Partial<TeamAssignmentResponse> = {},
): TeamAssignmentResponse => ({
  id: 'a-1',
  projectId: project.id,
  dealId: null,
  employeeId: 'e-1',
  employeeName: 'Сайтолог Дана',
  projectRoleId: 'r-site',
  roleCode: 'SITE',
  roleName: 'Сайтолог',
  stage: 'CONFIRMED',
  validFrom: '2026-12-01',
  validTo: null,
  endReason: null,
  endComment: null,
  replacedByAssignmentId: null,
  sourceAssignmentId: null,
  assignedById: 'u-ops',
  version: 2,
  ...overrides,
});
const ENUMS = {
  assignmentEndReason: [{ code: 'REPLACED', labelRu: 'Замена' }],
};

function open(tab: string, permissions: Permission[]) {
  return renderWithProviders(<App />, {
    route: `/projects/list/${project.id}?tab=${tab}`,
    session: sessionWith(['references.read', 'project.read', ...permissions]),
  });
}

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () =>
      ok(page([{ id: 'wu-post', code: 'POST', name: 'Пост' }])),
    ),
    http.get(`${API}/references/enums`, () => ok(ENUMS)),
    http.get(`${API}/references/project-roles`, () =>
      ok(page([{ id: 'r-site', code: 'SITE', name: 'Сайтолог' }])),
    ),
    http.get(`${API}/projects/${project.id}`, () => ok(project)),
  );
});

describe('команда проекта', () => {
  it('ставка «Не согласована» видна с compensation.read, без права колонки нет', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(
          page([
            member({ paymentTerm: null, rateStatus: 'NOT_AGREED' }),
            member({
              id: 'a-0',
              employeeName: 'Прежний сайтолог',
              endReason: 'REPLACED',
              endComment: 'Перегружен',
              validTo: '2026-11-30',
              paymentTerm: null,
              rateStatus: 'NOT_AGREED',
            }),
          ]),
        ),
      ),
    );
    open('team', ['team.read', 'compensation.read']);
    expect(await screen.findByText('Не согласована')).toBeVisible();
    const past = screen.getByRole('region', { name: 'Прошлые назначения' });
    expect(within(past).getByText('Перегружен')).toBeVisible();
  });

  it('без права на ставки колонки «Ставка» нет', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(page([member()])),
      ),
    );
    open('team', ['team.read']);
    expect(await screen.findByText('Сайтолог Дана')).toBeVisible();
    expect(
      screen.queryByRole('columnheader', { name: 'Ставка' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Назначить' }),
    ).not.toBeInTheDocument();
  });

  it('замена требует причину и отправляет версию назначения', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(page([member()])),
      ),
      http.get(`${API}/projects/${project.id}/candidates`, () =>
        ok(
          page([
            {
              employeeId: 'e-2',
              fullName: 'Сайтолог Ерлан',
              category: 'STAFF',
              position: null,
              activeProjects: 2,
              visibleProjects: [],
              inProject: false,
              maxActiveProjects: '4',
            },
          ]),
        ),
      ),
      http.post(
        `${API}/project-assignments/a-1/replace`,
        async ({ request }) => {
          body = await request.json();
          return ok(member({ id: 'a-2', employeeId: 'e-2' }));
        },
      ),
    );
    const user = userEvent.setup();
    open('team', ['team.read', 'project.team.write']);
    await user.click(await screen.findByRole('button', { name: 'Заменить' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByLabelText(/Сайтолог Ерлан/));
    expect(within(dialog).getByText(/из 4 по нормативу/)).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Заменить' }));
    expect(await within(dialog).findByText('Заполните поле')).toBeVisible();
    await user.type(
      within(dialog).getByLabelText(/Причина замены/),
      'Ушёл в другой проект',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Заменить' }));
    await screen.findByText('Участник заменён');
    expect(body).toEqual({
      version: 2,
      employeeId: 'e-2',
      projectRoleId: 'r-site',
      comment: 'Ушёл в другой проект',
    });
  });

  it('индивидуальная ставка: создаётся с начала назначения и сразу выбирается', async () => {
    let created: unknown;
    let pinned: unknown;
    server.use(
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(page([member({ paymentTerm: null, rateStatus: 'NOT_AGREED' })])),
      ),
      http.get(`${API}/employees/e-1/payment-terms`, () => ok(page([]))),
      http.post(`${API}/employees/e-1/payment-terms`, async ({ request }) => {
        created = await request.json();
        return ok({ id: 'term-own' }, 201);
      }),
      http.put(
        `${API}/project-assignments/a-1/payment-term`,
        async ({ request }) => {
          pinned = await request.json();
          return ok(member());
        },
      ),
    );
    const user = userEvent.setup();
    open('team', ['team.read', 'compensation.read', 'compensation.write']);
    await user.click(await screen.findByRole('button', { name: 'Ставка' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /Как задать/ }),
    );
    await user.click(
      await screen.findByRole('option', {
        name: 'Новая индивидуальная ставка',
      }),
    );
    await user.type(within(dialog).getByLabelText(/Оклад/), '300 000');
    await user.type(
      within(dialog).getByLabelText(/Основание/),
      'Согласовано с CEO',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await screen.findByText('Условия оплаты сохранены');
    expect(created).toEqual({
      assignmentId: 'a-1',
      validFrom: '2026-12-01',
      scheme: 'FIXED',
      fixedAmount: '300000',
      reason: 'Согласовано с CEO',
    });
    expect(pinned).toEqual({
      version: 2,
      paymentTermId: 'term-own',
      reason: 'Согласовано с CEO',
    });
  });

  it('объёмы: остаток и распределение с версией проекта', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/projects/${project.id}/scope-items`, () =>
        ok(
          page([
            {
              id: 'si-1',
              projectPeriodId: 'pp-1',
              name: 'Посты',
              billingType: 'MONTHLY',
              workUnitId: 'wu-post',
              plannedVolume: '8',
              completedVolume: '0',
              allocatedVolume: '2',
              unallocatedVolume: '6',
              quantity: '1',
            },
          ]),
        ),
      ),
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(page([member()])),
      ),
      http.put(
        `${API}/projects/${project.id}/scope-assignments`,
        async ({ request }) => {
          body = await request.json();
          return ok({
            scopeItemId: 'si-1',
            assignmentId: 'a-1',
            plannedVolume: '2.5',
          });
        },
      ),
    );
    const user = userEvent.setup();
    open('scope', ['project.scope.read', 'project.scope.assign', 'team.read']);
    expect(await screen.findByRole('cell', { name: '6' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Распределить' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /Исполнитель/ }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'Сайтолог Дана · Сайтолог' }),
    );
    await user.type(within(dialog).getByLabelText('Объём'), '2,5');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await screen.findByText('Объём распределён');
    expect(body).toEqual({
      version: 3,
      scopeItemId: 'si-1',
      assignmentId: 'a-1',
      plannedVolume: '2.5',
    });
  });

  it('«Подбор команды»: сделки и число кандидатов', async () => {
    server.use(
      http.get(`${API}/preliminary-teams`, () =>
        ok(
          page([
            {
              dealId: 'deal-5',
              dealNumber: 5,
              dealTitle: 'SMM для «Беты»',
              clientId: 'c-5',
              directionId: null,
              candidates: 2,
            },
          ]),
        ),
      ),
    );
    renderWithProviders(<App />, {
      route: '/projects/preliminary',
      session: sessionWith(['references.read', 'preliminary_team.read']),
    });
    const row = (await screen.findByText(/SMM для «Беты»/)).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('2')).toBeVisible();
  });
});
