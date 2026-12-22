import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../../app/App';
import type { Permission } from '../../auth/AuthContext';
import { page, renderWithProviders, sessionWith } from '../../../test/render';
import { API, http, ok, server } from '../../../test/server';

const TOTALS = {
  newParts: '66818',
  salaries: '250000',
  penalties: '0',
  adjustments: '0',
  monthTotal: '316818',
  incoming: '0',
  preliminary: '316818',
  future: '3182',
  employees: 2,
  incompleteEmployees: 0,
};

const STATEMENT = {
  id: 'st-1',
  directionId: 'd-adwave',
  directionName: 'Adwave',
  month: '2026-11-01',
  status: 'ON_REVIEW',
  revision: 2,
  runId: 'run-1',
  preparedAt: '2026-12-02T08:00:00Z',
  preparedByName: 'Финансист',
  approvedAt: null,
  approvedByName: null,
  closedAt: null,
  closedByName: null,
  needsRecalculation: false,
  totals: TOTALS,
  problemRows: 0,
  carryoverCount: 1,
  blockers: [],
  issues: [],
  visibleEmployees: 2,
  actions: ['RETURN', 'APPROVE', 'EXPORT'],
  versions: [],
  events: [
    {
      revision: 2,
      fromStatus: 'DRAFT',
      toStatus: 'ON_REVIEW',
      actorName: 'Финансист',
      reason: null,
      createdAt: '2026-12-02T08:05:00Z',
    },
  ],
};

const ROW = {
  employeeId: 'e-1',
  employeeName: 'DR.ZUB Таргетолог',
  newParts: '66818',
  incoming: '0',
  salary: '0',
  salaryProjectCount: null,
  penalties: '0',
  adjustments: '0',
  monthTotal: '66818',
  preliminary: '66818',
  future: '3182',
  complete: true,
  issueCodes: [],
  roles: [
    {
      projectRoleId: 'r-1',
      roleCode: 'TARGETOLOGIST',
      roleName: 'Таргетолог',
      projects: [
        {
          projectId: 'p-1',
          projectName: 'DR.ZUB',
          periodId: 'per-1',
          periodStartsOn: '2026-11-02',
          periodEndsOn: '2026-12-01',
          fullAmount: '70000',
          rateGrade: 'MIDDLE',
          sharePercent: '100',
          components: [
            { code: 'FIXED', amount: '30000', zeroReason: null },
            { code: 'TIKTOK', amount: '0', zeroReason: 'SERVICE_NOT_TIKTOK' },
          ],
          issueCodes: [],
          parts: [
            {
              month: '2026-11-01',
              from: '2026-11-02',
              to: '2026-11-30',
              days: 21,
              periodDays: 22,
              sharePercent: '100',
              amount: '66818',
              current: true,
              carried: false,
            },
          ],
        },
      ],
    },
  ],
  adjustmentRows: [],
};

function open(
  statement: Record<string, unknown> | null,
  permissions: Permission[] = [],
) {
  const calls: { url: string; body: unknown }[] = [];
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/adwave-payroll/months/:month`, () =>
      ok({ current: null, history: [] }),
    ),
    http.get(`${API}/adwave-payroll/statements/months/:month`, () =>
      ok({
        directionId: 'd-adwave',
        month: '2026-11-01',
        currentRun: null,
        statement,
        actions: statement ? [] : ['FORM'],
      }),
    ),
    http.get(`${API}/adwave-payroll/statements/st-1/rows`, () =>
      ok({
        revision: 2,
        selectedPreliminary: '66818',
        items: [ROW],
        meta: { total: 1, page: 1, limit: 50 },
      }),
    ),
    http.post(
      `${API}/adwave-payroll/statements/st-1/:action`,
      async ({ request }) => {
        calls.push({ url: request.url, body: await request.json() });
        return ok({ id: 'st-1' });
      },
    ),
  );
  renderWithProviders(<App />, {
    route: '/finance/adwave-payroll',
    session: sessionWith([
      'references.read',
      'accrual.read',
      'accrual.basis.read',
      ...permissions,
    ]),
  });
  return calls;
}

async function openStatements() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('tab', { name: 'Ведомости' }));
  return user;
}

describe('Ведомости AdWave', () => {
  it('нет ведомости и расчёта — подсказка сначала рассчитать месяц', async () => {
    open(null, ['accrual.calculate']);
    await openStatements();
    expect(
      await screen.findByText('Ведомости за месяц пока нет'),
    ).toBeVisible();
    expect(
      screen.getByText('Сначала рассчитайте месяц на вкладке «Расчёт».'),
    ).toBeVisible();
  });

  it('на проверке: итоги всей ведомости, разворот строки, утверждение целиком', async () => {
    const calls = open(STATEMENT, ['accrual.calculate', 'accrual.approve']);
    const user = await openStatements();
    const summary = await screen.findByRole('region', { name: 'Ведомость' });
    expect(within(summary).getByText('На проверке')).toBeVisible();
    expect(within(summary).getByText(/версия 2/)).toBeVisible();
    await user.click(await screen.findByText('DR.ZUB Таргетолог'));
    expect(screen.getByText(/21 из 22 раб\. дн\./)).toBeVisible();
    expect(screen.getByText(/услуга без TikTok/)).toBeVisible();

    await user.click(
      screen.getByRole('button', { name: 'Утвердить ведомость' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Версия 2, сотрудников: 2/)).toBeVisible();
    expect(
      within(dialog).getByText(/Утверждается вся ведомость целиком/),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Утвердить' }));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toContain('/approve');
    expect(calls[0]?.body).toMatchObject({
      revision: 2,
      idempotencyKey: expect.any(String) as string,
    });
  });

  it('возврат на доработку без причины не отправляется', async () => {
    const calls = open(STATEMENT, ['accrual.calculate', 'accrual.approve']);
    const user = await openStatements();
    await user.click(
      await screen.findByRole('button', { name: 'Вернуть на доработку' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', { name: 'Вернуть на доработку' }),
    );
    expect(
      await within(dialog).findByText('Укажите, что исправить'),
    ).toBeVisible();
    expect(calls).toHaveLength(0);
    await user.type(
      within(dialog).getByLabelText(/Что исправить/),
      'Проверьте оценку DR.ZUB',
    );
    await user.click(
      within(dialog).getByRole('button', { name: 'Вернуть на доработку' }),
    );
    expect(calls[0]?.body).toEqual({
      revision: 2,
      reason: 'Проверьте оценку DR.ZUB',
    });
  });

  it('доступ «свои»: итоги ведомости скрыты, массовых действий нет', async () => {
    open({ ...STATEMENT, totals: null, actions: [], events: [] });
    await openStatements();
    expect(
      await screen.findByText(
        'Видна только ваша строка: итоги ведомости скрыты.',
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Утвердить ведомость' }),
    ).not.toBeInTheDocument();
  });

  it('защищённая ведомость: расхождение видно, поправка — в открытом месяце', async () => {
    const sent = vi.fn();
    open({ ...STATEMENT, status: 'CLOSED', actions: ['EXPORT'] }, [
      'accrual.calculate',
    ]);
    server.use(
      http.get(`${API}/adwave-payroll/statements/st-1/discrepancies`, () =>
        ok({
          protected: true,
          unresolved: 0,
          canAdjust: true,
          rows: [
            {
              employeeId: 'e-1',
              employeeName: 'Таргетолог Оксана',
              delta: '-5000',
              compensated: '0',
              remaining: '-5000',
              lines: [
                {
                  kind: 'PART',
                  projectId: 'p-1',
                  projectName: 'DR.ZUB',
                  periodId: 'per-1',
                  roleName: 'Таргетолог',
                  month: '2026-11-01',
                  before: '66818',
                  after: '61818',
                  delta: '-5000',
                },
              ],
            },
          ],
        }),
      ),
      http.post(`${API}/adwave-payroll/adjustments`, async ({ request }) => {
        sent(await request.json());
        return ok({ id: 'adj-1' });
      }),
    );
    const user = await openStatements();
    const block = await screen.findByRole('region', {
      name: 'Расхождение с данными',
    });
    expect(within(block).getByRole('link', { name: 'DR.ZUB' })).toHaveAttribute(
      'href',
      '/projects/list/p-1?tab=team',
    );
    await user.click(
      within(block).getByRole('button', { name: /Создать поправку/ }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await vi.waitFor(() => {
      expect(sent).toHaveBeenCalledWith(
        expect.objectContaining({
          employeeId: 'e-1',
          kind: 'ADJUSTMENT',
          amount: '-5000',
          projectId: 'p-1',
          sourceStatementId: 'st-1',
        }),
      );
    });
  });
});
