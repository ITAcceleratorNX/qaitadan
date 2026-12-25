import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type {
  Permission,
  TeamAssignmentResponse,
} from '../../shared/api/schema';
import { termFixture } from '../../test/paymentTerm';
import { projectFixture, teamMemberFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const project = projectFixture();
const member = (overrides: Partial<TeamAssignmentResponse> = {}) =>
  teamMemberFixture({ projectId: project.id, ...overrides });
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
      ok(
        page([
          { id: 'wu-post', code: 'POST', name: 'Пост', quantityPrecision: 1 },
        ]),
      ),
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
              validTo: '2026-12-01',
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
    // Прошлые назначения свёрнуты, пока их не откроют
    expect(within(past).getByText('Перегружен')).not.toBeVisible();
    await userEvent.setup().click(within(past).getByText('Показать (1)'));
    expect(within(past).getByText('Перегружен')).toBeVisible();
    // validTo — первый день без участника: в команде виден последний день участия
    expect(within(past).getByText(/— 30\.11\.2026/)).toBeVisible();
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
    await user.click(
      await screen.findByRole('button', { name: 'Ещё действия' }),
    );
    await user.click(screen.getByRole('menuitem', { name: 'Заменить' }));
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
      idempotencyKey: expect.any(String) as string,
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
      idempotencyKey: expect.any(String) as string,
    });
    expect(pinned).toEqual({
      version: 2,
      paymentTermId: 'term-own',
      validFrom: '2026-12-01',
      reason: 'Согласовано с CEO',
    });
  });

  it('новая ставка с даты: условия берутся на неё, раньше последней смены нельзя', async () => {
    let pinned: unknown;
    const days: (string | null)[] = [];
    const pin = (id: string) => ({
      ...termFixture({ id, scheme: 'PER_PROJECT' }),
      individual: false,
      workUnitId: null,
    });
    server.use(
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(
          page([
            member({
              paymentTerm: pin('term-old'),
              rateStatus: 'AGREED',
              paymentTermSegments: [
                {
                  validFrom: '2026-12-01',
                  validTo: '2026-12-10',
                  paymentTerm: null,
                },
                {
                  validFrom: '2026-12-10',
                  validTo: null,
                  paymentTerm: pin('term-old'),
                },
              ],
            }),
          ]),
        ),
      ),
      http.get(`${API}/employees/e-1/payment-terms`, ({ request }) => {
        const { searchParams } = new URL(request.url);
        if (searchParams.has('assignmentId')) return ok(page([]));
        days.push(searchParams.get('date'));
        return ok(
          page([
            termFixture({
              id: 'term-new',
              scheme: 'PER_PROJECT',
              fixedAmount: null,
              perProjectAmount: '100000.00',
            }),
          ]),
        );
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
    const date = within(dialog).getByLabelText(/^Действует с/);
    const setDate = async (day: string) => {
      await user.clear(date);
      await user.type(date, day);
    };
    await user.type(within(dialog).getByLabelText(/Основание/), 'Индексация');
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    await setDate('2026-12-09');
    await user.click(save);
    expect(
      await within(dialog).findByText(
        'Не раньше последней смены условий: 10.12.2026',
      ),
    ).toBeVisible();
    expect(pinned).toBeUndefined();

    await setDate('2026-12-16');
    expect(
      within(dialog).getByText(/До 15.12.2026 включительно/),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: /Условия оплаты/ }),
    );
    await user.click(await screen.findByRole('option', { name: /100\s000/ }));
    expect(days).toContain('2026-12-16');
    await user.click(save);
    await screen.findByText('Условия оплаты сохранены');
    expect(pinned).toEqual({
      version: 2,
      paymentTermId: 'term-new',
      validFrom: '2026-12-16',
      reason: 'Индексация',
    });
  });

  it('в списке условий видны суммы', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/assignments`, () =>
        ok(page([member({ paymentTerm: null, rateStatus: 'NOT_AGREED' })])),
      ),
      http.get(`${API}/employees/e-1/payment-terms`, ({ request }) =>
        ok(
          page(
            new URL(request.url).searchParams.has('assignmentId')
              ? []
              : [
                  termFixture({
                    scheme: 'PER_PROJECT',
                    fixedAmount: null,
                    perProjectAmount: '50000.00',
                  }),
                ],
          ),
        ),
      ),
    );
    const user = userEvent.setup();
    open('team', ['team.read', 'compensation.read', 'compensation.write']);
    await user.click(await screen.findByRole('button', { name: 'Ставка' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: /Условия оплаты/ }),
    );
    expect(
      await screen.findByRole('option', {
        name: /^За проект 50\s000\s₸ · Все специализации/,
      }),
    ).toBeVisible();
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
});
