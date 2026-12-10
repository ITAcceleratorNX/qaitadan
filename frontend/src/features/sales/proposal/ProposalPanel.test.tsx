import { screen, within } from '@testing-library/react';
import type { DealResponse } from '../../../shared/api/schema';
import {
  renderWithProviders,
  sessionWithGrants,
  page,
} from '../../../test/render';
import { API, http, ok, server } from '../../../test/server';
import { ReferencesProvider } from '../../references/ReferencesContext';
import { FinalProposalModal } from '../FinalProposalModal';
import { ProposalPanel } from './ProposalPanel';

const deal = {
  id: 'deal',
  stage: 'FINAL_PROPOSAL',
  status: 'OPEN',
} as DealResponse;
const proposal = {
  id: 'proposal',
  dealId: deal.id,
  version: 2,
  versionNo: 4,
  number: 1,
  kind: 'FINAL',
  status: 'SENT',
  currency: 'KZT',
  sourceCalculationId: 'calculation',
  totalAmount: '1800000.00',
  createdAt: '2026-12-09T09:00:00Z',
  items: [],
};
const session = sessionWithGrants([
  { permission: 'deal.read', scope: 'RESPONSIBLE', directionIds: null },
  { permission: 'deal.write', scope: 'RESPONSIBLE', directionIds: null },
  { permission: 'deal.finance.read', scope: 'RESPONSIBLE', directionIds: null },
]);

describe('КП сделки', () => {
  beforeEach(() => {
    server.use(
      http.get(`${API}/deals/deal/calculations`, () =>
        ok([{ id: 'calculation', status: 'FIXED', number: 1 }]),
      ),
    );
  });
  it('создаёт КП только по ссылке на зафиксированный расчёт, без суммы и ресурсов в запросе', async () => {
    let payload: unknown;
    server.use(
      http.get(`${API}/deals/deal/proposals`, () => ok(page([]))),
      http.get(`${API}/deals/deal/calculations`, () =>
        ok([
          {
            id: 'calculation',
            status: 'FIXED',
            number: 3,
            price: '1800000.00',
            services: [{ serviceId: 's', name: 'Контент', volume: '4' }],
          },
        ]),
      ),
      http.post(
        `${API}/deals/deal/proposals/from-calculation`,
        async ({ request }) => {
          payload = await request.json();
          return ok(proposal);
        },
      ),
    );
    const { user } = renderWithProviders(
      <ReferencesProvider>
        <ProposalPanel deal={deal} canWrite />
      </ReferencesProvider>,
      { session },
    );
    await user.click(
      await screen.findByRole('button', { name: 'Создать КП из расчёта' }),
    );
    const modal = await screen.findByRole('dialog');
    const line = await within(modal).findByRole('listitem');
    expect(within(line).getByText('Контент')).toBeVisible();
    expect(within(line).getByText('4')).toBeVisible();
    await user.click(
      within(modal).getByRole('button', { name: 'Создать черновик КП' }),
    );
    expect(
      await screen.findByText('Черновик КП создан из расчёта'),
    ).toBeVisible();
    expect(payload).toMatchObject({
      calculationId: 'calculation',
      kind: 'FINAL',
    });
  });

  it('подтверждает выбранную отправленную версию с датой и комментарием', async () => {
    let payload: unknown;
    server.use(
      http.get(`${API}/deals/deal/proposals`, () => ok(page([proposal]))),
      http.post(`${API}/proposals/proposal/confirm`, async ({ request }) => {
        payload = await request.json();
        return ok({ ...proposal, status: 'APPROVED' });
      }),
    );
    const { user } = renderWithProviders(
      <FinalProposalModal deal={deal} onClose={() => undefined} />,
      { session },
    );
    await user.click(
      await screen.findByRole('button', { name: /Отправленная версия/ }),
    );
    await user.click(await screen.findByRole('option', { name: /№1 / }));
    await user.type(
      screen.getByLabelText(/Комментарий клиента/),
      'Состав и цена подтверждены',
    );
    await user.click(
      screen.getByRole('button', { name: 'Подтвердить финальное КП' }),
    );
    expect(
      await screen.findByText('Подтверждение клиента сохранено'),
    ).toBeVisible();
    expect(payload).toMatchObject({
      version: 2,
      comment: 'Состав и цена подтверждены',
    });
    expect(Object.keys(payload as object).sort()).toEqual([
      'comment',
      'confirmedOn',
      'version',
    ]);
  });

  it('в режиме чтения показывает историю без действий изменения', async () => {
    server.use(
      http.get(`${API}/deals/deal/proposals`, () => ok(page([proposal]))),
    );
    renderWithProviders(
      <ReferencesProvider>
        <ProposalPanel deal={deal} canWrite={false} />
      </ReferencesProvider>,
      { session },
    );
    expect(
      await screen.findByText(/Из зафиксированного расчёта/),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Создать КП из расчёта' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Отметить отправленным' }),
    ).not.toBeInTheDocument();
  });
  it.each([
    ['GENERAL', 'QUALIFICATION', 'DRAFT', true],
    ['GENERAL', 'FINAL_PROPOSAL', 'DRAFT', false],
    ['GENERAL', 'FINAL_PROPOSAL', 'SENT', false],
    ['FINAL', 'FINAL_PROPOSAL', 'DRAFT', true],
  ] as const)(
    'действия КП %s на этапе %s со статусом %s соответствуют серверу',
    async (kind, stage, status, allowed) => {
      server.use(
        http.get(`${API}/deals/deal/proposals`, () =>
          ok(
            page([
              {
                ...proposal,
                kind,
                status,
                sourceCalculationId: kind === 'GENERAL' ? null : 'calculation',
              },
            ]),
          ),
        ),
        http.get(`${API}/private-files`, () => ok(page([]))),
      );
      renderWithProviders(
        <ReferencesProvider>
          <ProposalPanel deal={{ ...deal, stage }} canWrite />
        </ReferencesProvider>,
        { session },
      );
      expect(
        await screen.findByText(
          /Из зафиксированного расчёта|Внешняя версия без связи/,
        ),
      ).toBeVisible();
      const send = screen.queryByRole('button', {
        name: 'Отметить отправленным',
      });
      if (allowed)
        expect(
          await screen.findByRole('button', { name: 'Отметить отправленным' }),
        ).toBeVisible();
      else {
        expect(send).not.toBeInTheDocument();
        expect(
          screen.queryByRole('button', { name: 'Новая редакция' }),
        ).not.toBeInTheDocument();
        expect(
          screen.queryByLabelText(/Файл PDF или DOCX/),
        ).not.toBeInTheDocument();
      }
      if (
        kind === 'GENERAL' &&
        stage === 'FINAL_PROPOSAL' &&
        status === 'DRAFT'
      )
        expect(screen.getByText(/Общее КП доступно на этапах/)).toBeVisible();
    },
  );
});
