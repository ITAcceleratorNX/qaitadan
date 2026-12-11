import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type {
  ProlongationCardDetailResponse,
  ProlongationCardResponse,
} from '../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';

const row: ProlongationCardResponse = {
  periodId: 'p-1',
  periodVersion: 3,
  seqNo: 1,
  projectId: 'pr-1',
  projectName: 'Кофейня «Бариста»',
  projectStatus: 'ACTIVE',
  clientId: 'c-1',
  directionId: 'd-1',
  directionName: 'Qaitadan',
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  dueOn: '2026-12-26',
  taskFrom: '2026-12-21',
  result: 'PENDING',
  decidedAt: null,
  refusalReasonName: null,
  refusalComment: null,
  responsible: { employeeId: 'e-1', fullName: 'Маркетолог Алия' },
  blocker: null,
  preparation: 'NOT_STARTED',
  overdue: false,
  notes: null,
  task: null,
  contractVersionId: null,
};
const blocked: ProlongationCardResponse = {
  ...row,
  periodId: 'p-2',
  projectName: 'Без ответственного',
  responsible: null,
  blocker: 'NO_RESPONSIBLE',
  overdue: true,
};
const detail: ProlongationCardDetailResponse = { ...row, history: [] };
/** Кнопка «Открыть» первой строки реестра. */
function firstOpen() {
  const [button] = screen.getAllByRole('button', { name: 'Открыть' });
  if (!button) throw new Error('Реестр пуст');
  return button;
}

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
    http.get(`${API}/prolongations`, () => ok(page([row, blocked]))),
    http.get(`${API}/prolongations/p-1`, () => ok(detail)),
    http.get(`${API}/references/prolongation-refusal-reasons`, () =>
      ok(page([{ id: 'r-1', name: 'Бюджет', isActive: true }])),
    ),
  );
});

describe('пролонгация', () => {
  it('реестр показывает блокер и просрочку; отчёт сохраняется с версией 0', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.put(`${API}/prolongations/p-1/report`, async ({ request }) => {
        bodies.push(await request.json());
        return ok({ ...row, preparation: 'REPORT_READY' });
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, {
      route: '/projects/prolongation',
      session: sessionWith([
        'references.read',
        'prolongation.read',
        'prolongation.write',
      ]),
    });
    await screen.findByText('Кофейня «Бариста»');
    expect(screen.getByText(/Нет ответственного/)).toBeInTheDocument();
    expect(screen.getByText('Просрочено')).toBeInTheDocument();

    await user.click(firstOpen());
    const dialog = await screen.findByRole('dialog');
    const report = within(dialog).getByRole('region', { name: 'Отчёт' });
    await user.click(
      within(report).getByRole('checkbox', { name: 'Отчёт готов' }),
    );
    await user.type(
      within(report).getByLabelText('Ссылка на отчёт'),
      'https://docs.example.test/r',
    );
    await user.click(
      within(report).getByRole('button', { name: 'Сохранить отчёт' }),
    );
    await vi.waitFor(() => {
      expect(bodies).toEqual([
        {
          version: 0,
          reportReady: true,
          reportComment: null,
          reportUrl: 'https://docs.example.test/r',
        },
      ]);
    });
  });

  it('история: служебные поля журнала не показываются', async () => {
    server.use(
      http.get(`${API}/prolongations/p-1`, () =>
        ok({
          ...detail,
          history: [
            {
              id: 'h-1',
              occurredAt: '2026-12-11T07:48:00.000Z',
              action: 'UPDATE',
              subject: 'PERIOD',
              actorName: 'Тимур Касымов',
              fields: [
                'decidedAt',
                'decidedById',
                'prolongationResult',
                'updatedById',
              ],
            },
          ],
        }),
      ),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, {
      route: '/projects/prolongation',
      session: sessionWith(['references.read', 'prolongation.read']),
    });
    await screen.findByText('Кофейня «Бариста»');
    await user.click(firstOpen());
    const history = await screen.findByRole('region', { name: 'История' });
    expect(within(history).getByRole('listitem')).toHaveTextContent(
      /Тимур Касымов · период: итог$/,
    );
  });

  it('итог: до начала периода — подсказка; без созвона нет «Продлён»', async () => {
    let card: ProlongationCardDetailResponse = {
      ...detail,
      startsOn: '2099-01-01',
      endsOn: '2099-01-31',
    };
    server.use(http.get(`${API}/prolongations/p-1`, () => ok(card)));
    const user = userEvent.setup();
    renderWithProviders(<App />, {
      route: '/projects/prolongation',
      session: sessionWith([
        'references.read',
        'prolongation.read',
        'prolongation.write',
      ]),
    });
    await screen.findByText('Кофейня «Бариста»');
    await user.click(firstOpen());
    let decision = await within(await screen.findByRole('dialog')).findByRole(
      'region',
      { name: 'Итог' },
    );
    expect(decision).toHaveTextContent(/Период начнётся 01\.01\.2099/);
    expect(
      within(decision).queryByRole('button', { name: 'Записать итог' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Закрыть окно' }));

    card = { ...detail };
    await user.click(firstOpen());
    decision = await within(await screen.findByRole('dialog')).findByRole(
      'region',
      { name: 'Итог' },
    );
    expect(decision).toHaveTextContent(/станет доступен, когда созвон/);
    await user.click(within(decision).getByRole('button', { name: /^Итог/ }));
    expect(
      screen.queryByRole('option', { name: 'Продлён' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Не продлён' }),
    ).toBeInTheDocument();
  });

  it('«Не продлён» без причины не отправляется', async () => {
    let sent = false;
    server.use(
      http.post(`${API}/project-periods/p-1/prolongation`, () => {
        sent = true;
        return ok({});
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<App />, {
      route: '/projects/prolongation',
      session: sessionWith([
        'references.read',
        'prolongation.read',
        'prolongation.write',
      ]),
    });
    await screen.findByText('Кофейня «Бариста»');
    await user.click(firstOpen());
    const dialog = await screen.findByRole('dialog');
    const decision = within(dialog).getByRole('region', { name: 'Итог' });
    await user.click(within(decision).getByRole('button', { name: /^Итог/ }));
    await user.click(await screen.findByRole('option', { name: 'Не продлён' }));
    await user.click(
      within(decision).getByRole('button', { name: 'Записать итог' }),
    );
    expect(
      await within(decision).findByText('Выберите причину непродления'),
    ).toBeInTheDocument();
    expect(sent).toBe(false);
  });
});
