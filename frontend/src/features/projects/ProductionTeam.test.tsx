import { screen, within } from '@testing-library/react';
import { App } from '../../app/App';
import type {
  Permission,
  ProjectVolumeResponse,
  TeamAssignmentResponse,
} from '../../shared/api/schema';
import { termFixture, USUAL_RATE } from '../../test/paymentTerm';
import { projectFixture, teamMemberFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';
import { REEL_UNIT } from '../../test/task';

const project = projectFixture();
const PERIOD = 'period-12';
const pinned = {
  ...termFixture({
    scheme: 'PER_PROJECT',
    fixedAmount: null,
    perProjectAmount: '80000.00',
    ...USUAL_RATE,
  }),
  individual: false,
  workUnitId: null,
};
const editor = (
  overrides: Partial<TeamAssignmentResponse> = {},
): TeamAssignmentResponse =>
  teamMemberFixture({
    projectId: project.id,
    employeeName: 'Сотрудник 01',
    projectRoleId: 'r-editor',
    roleCode: 'VIDEO_EDITOR',
    roleName: 'Монтажёр',
    paymentTerm: pinned,
    rateStatus: 'AGREED',
    ...overrides,
  });
const volume = (
  overrides: Partial<ProjectVolumeResponse>,
): ProjectVolumeResponse => ({
  scopeItemId: 'item-reels',
  itemName: 'Reels',
  workUnitId: REEL_UNIT.id,
  assignmentId: 'a-1',
  employeeId: 'e-1',
  employeeName: 'Сотрудник 01',
  active: true,
  contractPlan: '20',
  allocated: '12',
  sharePercent: '60',
  accepted: '9',
  reserved: '1',
  executionRemainder: '3',
  available: '2',
  completionPercent: '75',
  ...overrides,
});
const unclear = (
  gaps: NonNullable<NonNullable<TeamAssignmentResponse['payroll']>['gaps']>,
): TeamAssignmentResponse['payroll'] => ({
  periodId: PERIOD,
  readiness: 'NEEDS_CLARIFICATION',
  gaps,
  payPercent: {
    readiness: 'NEEDS_CLARIFICATION',
    source: null,
    measured: null,
    reason: 'PAY_PERCENT_SOURCE_NOT_SET',
  },
});
const ready: TeamAssignmentResponse['payroll'] = {
  periodId: PERIOD,
  readiness: 'READY',
  gaps: [],
  payPercent: {
    readiness: 'READY',
    source: 'PLAN_COMPLETION',
    measured: '125',
    payable: '100',
  },
};

/** Два монтажёра на одних роликах: 12 и 8 из 20 (ТЗ Production 3.1 §4). */
const FIRST = editor({ payroll: unclear(['PAY_PERCENT_SOURCE_NOT_SET']) });
const SECOND = editor({
  id: 'a-2',
  employeeId: 'e-2',
  employeeName: 'Сотрудник 02',
  payroll: ready,
});

const RATES: Permission[] = ['compensation.read', 'compensation.write'];

function open(
  permissions: Permission[],
  rows: () => TeamAssignmentResponse[] = () => [FIRST, SECOND],
  query = '',
) {
  const team: URLSearchParams[] = [];
  server.use(
    http.get(`${API}/projects/${project.id}/assignments`, ({ request }) => {
      team.push(new URL(request.url).searchParams);
      return ok(page(rows()));
    }),
  );
  const view = renderWithProviders(<App />, {
    route: `/projects/list/${project.id}?tab=team${query}`,
    session: sessionWith([
      'references.read',
      'project.read',
      'team.read',
      ...permissions,
    ]),
  });
  return { ...view, team };
}

const members = () =>
  screen.findByRole('region', { name: 'Участники проекта' });
const rowOf = async (name: string) => {
  const row = (await within(await members()).findByText(name)).closest('tr');
  if (!row) throw new Error(`Строки нет: ${name}`);
  return row;
};

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([REEL_UNIT]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        assignmentEndReason: [{ code: 'REPLACED', labelRu: 'Замена' }],
        paymentScheme: [{ code: 'PER_PROJECT', labelRu: 'За проект' }],
        payrollReadiness: [
          { code: 'READY', labelRu: 'Готово' },
          { code: 'NEEDS_CLARIFICATION', labelRu: 'Требует уточнения' },
        ],
        accrualBlocker: [
          {
            code: 'PAY_PERCENT_SOURCE_NOT_SET',
            labelRu: 'Не выбран источник процента',
          },
          { code: 'RATE_NOT_AGREED', labelRu: 'Ставка не согласована' },
          { code: 'PLAN_IS_ZERO', labelRu: 'Не распределён личный план' },
          { code: 'TERM_NOT_SELECTED', labelRu: 'Условия не выбраны' },
        ],
        payPercentSource: [
          { code: 'PLAN_COMPLETION', labelRu: 'Выполнение личного плана' },
          { code: 'MANUAL', labelRu: 'Вводится вручную' },
        ],
      }),
    ),
    http.get(`${API}/references/project-roles`, () =>
      ok(page([{ id: 'r-editor', code: 'VIDEO_EDITOR', name: 'Монтажёр' }])),
    ),
    http.get(`${API}/projects/${project.id}`, () => ok(project)),
    http.get(`${API}/projects/${project.id}/periods`, () =>
      ok(
        page([
          {
            id: PERIOD,
            seqNo: 1,
            startsOn: '2026-12-01',
            endsOn: '2026-12-31',
          },
          {
            id: 'period-01',
            seqNo: 2,
            startsOn: '2027-01-01',
            endsOn: '2027-01-31',
          },
        ]),
      ),
    ),
    http.get(`${API}/projects/${project.id}/volumes`, () =>
      ok([
        volume({}),
        volume({
          assignmentId: 'a-2',
          allocated: '8',
          sharePercent: '40',
          accepted: '10',
          reserved: '0',
          executionRemainder: '-2',
          available: '0',
          completionPercent: '125',
        }),
      ]),
    ),
    http.get(`${API}/project-assignments/:id/pay-percents`, () => ok(page([]))),
  );
});

describe('команда Production', () => {
  it('строка на назначение: план, доля, исполнение, процент и готовность', async () => {
    const { user } = open(['project.scope.read', ...RATES]);
    const first = await rowOf('Сотрудник 01');
    expect(
      await within(first).findByText(/12 из 20 ролик · доля 60 %/),
    ).toBeVisible();
    expect(
      within(first).getByText('Принято 9 (75 %), в работе 1, осталось 3'),
    ).toBeVisible();
    expect(within(first).getByText('Процент не согласован')).toBeVisible();
    expect(within(first).getByText('Требует уточнения')).toBeVisible();

    const second = await rowOf('Сотрудник 02');
    // Факт выше плана виден как есть, а к оплате — по правилу
    expect(
      within(second).getByText('К оплате 100 %, по факту 125 %'),
    ).toBeVisible();
    expect(within(second).getByText('Готово')).toBeVisible();

    await user.click(screen.getByLabelText('Только «Требует уточнения»'));
    expect(
      within(await members()).queryByText('Сотрудник 02'),
    ).not.toBeInTheDocument();
  });

  it('без финансовых прав видна неполнота, но не причины, ставка и процент', async () => {
    open(['project.scope.read'], () => [
      teamMemberFixture({
        projectId: project.id,
        employeeName: 'Сотрудник 01',
        payroll: { periodId: PERIOD, readiness: 'NEEDS_CLARIFICATION' },
      }),
    ]);
    const row = await rowOf('Сотрудник 01');
    expect(within(row).getByText('Требует уточнения')).toBeVisible();
    expect(
      screen.queryByRole('columnheader', { name: 'Ставка' }),
    ).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/₸|[Пп]роцент/);
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
  });

  it('каждая причина ведёт туда, где её исправляют', async () => {
    open(['project.scope.read', ...RATES], () => [
      editor({ payroll: unclear(['RATE_NOT_AGREED', 'PLAN_IS_ZERO']) }),
    ]);
    const row = await rowOf('Сотрудник 01');
    expect(
      within(row).getByRole('link', { name: 'Ставка не согласована' }),
    ).toHaveAttribute(
      'href',
      `/team/employees/e-1?tab=payment&direction=${project.directionId ?? ''}`,
    );
    expect(
      within(row).getByRole('link', { name: 'Не распределён личный план' }),
    ).toHaveAttribute(
      'href',
      `/projects/list/${project.id}?tab=scope&period=${PERIOD}`,
    );
  });

  it('ушедший исполнитель остаётся в списке периода, где работал', async () => {
    open(RATES, () => [
      editor({
        validTo: '2026-12-16',
        endReason: 'REPLACED',
        payroll: unclear(['TERM_NOT_SELECTED']),
      }),
      SECOND,
    ]);
    const row = await rowOf('Сотрудник 01');
    // У закрытого участия условия не меняют: причина без кнопки
    expect(within(row).getByText('Условия не выбраны')).toBeVisible();
    expect(
      within(row).queryByRole('button', { name: 'Условия не выбраны' }),
    ).not.toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Процент' })).toBeVisible();
    expect(
      screen.queryByRole('region', { name: 'Прошлые назначения' }),
    ).not.toBeInTheDocument();
  });

  it('период из ссылки уходит в запрос и сохраняется между вкладками', async () => {
    const { user, team } = open(
      ['project.scope.read'],
      undefined,
      `&period=${PERIOD}`,
    );
    await members();
    expect(team.at(-1)?.get('periodId')).toBe(PERIOD);
    expect(
      await screen.findByRole('button', { name: 'Договорный период' }),
    ).toHaveTextContent('01.12.2026 — 31.12.2026');
    const scope: URLSearchParams[] = [];
    server.use(
      http.get(`${API}/projects/${project.id}/scope-items`, ({ request }) => {
        scope.push(new URL(request.url).searchParams);
        return ok(page([]));
      }),
    );
    await user.click(screen.getByRole('tab', { name: 'Объёмы' }));
    await vi.waitFor(() => {
      expect(scope.at(-1)?.get('periodId')).toBe(PERIOD);
    });
  });
});

describe('процент для оплаты', () => {
  const choose = async (bodies: unknown[], answer: () => Response) => {
    server.use(
      http.put(
        `${API}/project-assignments/a-1/pay-percent`,
        async ({ request }) => {
          bodies.push(await request.json());
          return answer();
        },
      ),
    );
    return Promise.resolve();
  };
  const fill = async (user: ReturnType<typeof open>['user']) => {
    const row = await rowOf('Сотрудник 01');
    await user.click(
      within(row).getByRole('button', { name: 'Не выбран источник процента' }),
    );
    const dialog = await screen.findByRole('dialog');
    // «Как в условиях» ничего не исправит, пока источника нет и там
    expect(
      within(dialog).getByText(/В условиях оплаты источник не выбран/),
    ).toBeVisible();
    await user.click(
      within(dialog).getByRole('button', { name: /Откуда брать/ }),
    );
    await user.click(
      await screen.findByRole('option', { name: 'Вводится вручную' }),
    );
    await user.type(
      within(dialog).getByLabelText(/Причина/),
      'По договорённости',
    );
    return dialog;
  };

  it('ручной процент требует значение и причину, повтор уходит с тем же ключом', async () => {
    const bodies: { idempotencyKey?: string }[] = [];
    let lost = true;
    await choose(bodies, () => {
      if (!lost) return ok({ id: 'choice-1' });
      lost = false;
      return fail(503, 'SERVICE_UNAVAILABLE', 'Сервер недоступен');
    });
    const { user } = open(RATES);
    const dialog = await fill(user);
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    await user.click(save);
    expect(
      await within(dialog).findByText(/Процент: число от 0 до 999/),
    ).toBeVisible();
    expect(bodies).toHaveLength(0);

    await user.type(
      within(dialog).getByLabelText(/Процент для оплаты, %/),
      '60',
    );
    await user.click(save);
    expect(await within(dialog).findByText(/Сервер недоступен/)).toBeVisible();
    // Введённое не теряется, а повтор не создаст вторую версию
    expect(within(dialog).getByLabelText(/Причина/)).toHaveValue(
      'По договорённости',
    );
    await user.click(save);
    await screen.findByText('Процент для оплаты сохранён');
    expect(bodies[1]).toEqual({
      version: 2,
      projectPeriodId: PERIOD,
      source: 'MANUAL',
      percent: '60',
      reason: 'По договорённости',
      idempotencyKey: bodies[0]?.idempotencyKey,
    });
  });

  it('чужое изменение показывается, новая версия берётся только по кнопке', async () => {
    const bodies: { version?: number }[] = [];
    let changed = false;
    await choose(bodies, () => {
      if (changed) return ok({ id: 'choice-1' });
      changed = true;
      return fail(409, 'CONCURRENT_MODIFICATION', 'Запись уже изменили');
    });
    const { user } = open(RATES, () => [
      changed
        ? {
            ...FIRST,
            version: 3,
            payroll: {
              periodId: PERIOD,
              readiness: 'READY',
              gaps: [],
              payPercent: {
                readiness: 'READY',
                source: 'MANUAL',
                measured: '50',
                payable: '50',
              },
            },
          }
        : FIRST,
    ]);
    const dialog = await fill(user);
    await user.type(
      within(dialog).getByLabelText(/Процент для оплаты, %/),
      '60',
    );
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    await user.click(save);
    expect(
      await within(dialog).findByText('Процент для оплаты: 50 %.'),
    ).toBeVisible();
    expect(save).toBeDisabled();
    expect(bodies).toMatchObject([{ version: 2 }]);

    await user.click(
      within(dialog).getByRole('button', { name: 'Обновить запись' }),
    );
    expect(within(dialog).getByLabelText(/Процент для оплаты, %/)).toHaveValue(
      '60',
    );
    await user.click(save);
    await screen.findByText('Процент для оплаты сохранён');
    expect(bodies[1]).toMatchObject({ version: 3, percent: '60' });
  });
});

describe('замена и распределение', () => {
  it('новому исполнителю предлагается только свободный остаток', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get(`${API}/projects/${project.id}/candidates`, () =>
        ok(
          page([
            {
              employeeId: 'e-3',
              fullName: 'Сотрудник 03',
              category: 'STAFF',
              position: null,
              activeProjects: 0,
              visibleProjects: [],
              inProject: false,
            },
          ]),
        ),
      ),
      http.post(
        `${API}/project-assignments/a-1/replace`,
        async ({ request }) => {
          bodies.push(await request.json());
          return ok(editor({ id: 'a-3' }));
        },
      ),
    );
    const { user } = open(['project.scope.read', 'project.team.write']);
    const row = await rowOf('Сотрудник 01');
    await within(row).findByText(/доля 60 %/);
    await user.click(within(row).getByRole('button', { name: 'Ещё действия' }));
    await user.click(screen.getByRole('menuitem', { name: 'Заменить' }));
    const dialog = await screen.findByRole('dialog');
    const rest = within(dialog).getByLabelText('Reels');
    expect(rest).toHaveValue('2');
    expect(
      within(dialog).getByText(/План 12, принято 9, в работе 1 — свободно 2/),
    ).toBeVisible();
    expect(within(dialog).getByText(/переназначьте их/)).toBeVisible();
    await user.click(await within(dialog).findByLabelText(/Сотрудник 03/));
    await user.type(within(dialog).getByLabelText(/Причина/), 'Отпуск');
    const save = within(dialog).getByRole('button', { name: 'Заменить' });
    await user.clear(rest);
    await user.type(rest, '3');
    await user.click(save);
    expect(await within(dialog).findByText('Свободно только 2')).toBeVisible();
    await user.clear(rest);
    await user.type(rest, '2');
    await user.click(save);
    await screen.findByText('Участник заменён');
    expect(bodies).toMatchObject([
      { handover: [{ scopeItemId: 'item-reels', plannedVolume: '2' }] },
    ]);
  });

  it('доля превращается в точный объём, дробный ролик не сохраняется', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.get(`${API}/projects/${project.id}/scope-items`, () =>
        ok(
          page([
            {
              id: 'item-reels',
              projectPeriodId: PERIOD,
              name: 'Reels',
              billingType: 'MONTHLY',
              workUnitId: REEL_UNIT.id,
              plannedVolume: '20',
              completedVolume: '9',
              allocatedVolume: '12',
              unallocatedVolume: '8',
              quantity: '1',
            },
          ]),
        ),
      ),
      http.put(
        `${API}/projects/${project.id}/scope-assignments`,
        async ({ request }) => {
          bodies.push(await request.json());
          return ok({
            scopeItemId: 'item-reels',
            assignmentId: 'a-1',
            plannedVolume: '14',
          });
        },
      ),
    );
    const { user } = open(['project.scope.read', 'project.scope.assign']);
    await members();
    await user.click(screen.getByRole('tab', { name: 'Объёмы' }));
    await user.click(
      await screen.findByRole('button', { name: 'Распределить' }),
    );
    const dialog = await screen.findByRole('dialog');
    const pick = async (field: RegExp, option: RegExp) => {
      await user.click(within(dialog).getByRole('button', { name: field }));
      await user.click(await screen.findByRole('option', { name: option }));
    };
    await pick(/Исполнитель/, /Сотрудник 01/);
    // Прежний план уже в поле: пустое поле сняло бы распределение
    expect(within(dialog).getByLabelText('Объём')).toHaveValue('12');
    await pick(/Как задать/, /Доля/);
    const share = within(dialog).getByLabelText(/^Доля/);
    expect(share).toHaveValue('60');
    const set = async (value: string) => {
      await user.clear(share);
      await user.type(share, value);
    };
    const save = within(dialog).getByRole('button', { name: 'Сохранить' });
    await set('7');
    await user.click(save);
    expect(
      await within(dialog).findByText(/Это 1,4, а у единицы/),
    ).toBeVisible();
    expect(bodies).toHaveLength(0);
    await set('45');
    expect(
      within(dialog).getByText('План не может быть меньше 10.'),
    ).toBeVisible();
    await set('70');
    expect(
      within(dialog).getByText('Останется нераспределённым 6.'),
    ).toBeVisible();
    await user.click(save);
    await screen.findByText('Объём распределён');
    expect(bodies).toMatchObject([{ plannedVolume: '14', version: 3 }]);
  });
});
