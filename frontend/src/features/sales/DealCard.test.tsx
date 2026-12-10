import { screen } from '@testing-library/react';
import type { DealResponse, GrantResponse } from '../../shared/api/schema';
import {
  page,
  renderWithProviders,
  sessionWithGrants,
} from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { DealCard } from './DealCard';

const ME = '00000000-0000-4000-8000-000000000001';
const grant = (
  permission: GrantResponse['permission'],
  scope: GrantResponse['scope'],
) => ({ permission, scope, directionIds: null });

/** РОП ведёт свои сделки; руководство читает все, но этапы не меняет. */
const SALES_HEAD = [
  grant('deal.read', 'RESPONSIBLE'),
  grant('deal.amount.read', 'RESPONSIBLE'),
  grant('deal.write', 'RESPONSIBLE'),
  grant('references.read', 'ALL'),
];
const MANAGEMENT = [
  grant('deal.read', 'ALL'),
  grant('deal.amount.read', 'ALL'),
  grant('references.read', 'ALL'),
];

const deal = (overrides: Partial<DealResponse>): DealResponse => ({
  id: 'deal-1',
  number: 7,
  title: 'SMM на квартал',
  amount: null,
  currency: 'KZT',
  clientId: 'client-1',
  clientName: 'ТОО Кофейня',
  contactId: null,
  responsibleUserId: ME,
  responsibleName: 'Тестовый Пользователь',
  directionId: null,
  stage: 'FIRST_CALL',
  status: 'OPEN',
  expectedCloseOn: null,
  lostReasonId: null,
  lostComment: null,
  lostAt: null,
  wonAt: null,
  approvedProposalId: null,
  version: 3,
  createdAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
  ...overrides,
});

const NOTES = [
  {
    id: 'note-1',
    dealId: 'deal-1',
    kind: 'EXTERNAL_DATA',
    stage: 'PROJECT_CALCULATION',
    text: 'Смета подрядчика: 400 000',
    createdById: ME,
    createdByName: 'Тестовый Пользователь',
    createdAt: '2026-12-08T11:00:00Z',
  },
];
const CHANGES = [
  {
    id: '12',
    action: 'UPDATE',
    occurredAt: '2026-12-08T12:00:00Z',
    actorUserId: ME,
    actorName: 'Тестовый Пользователь',
    changes: [
      { field: 'stage', from: 'PROJECT_CALCULATION', to: 'SECOND_CALL' },
      {
        field: 'responsibleUserId',
        from: ME,
        to: 'u-2',
        fromLabel: 'Тестовый Пользователь',
        toLabel: 'Айгерим Нурлановна',
      },
    ],
  },
];

function renderCard(card: DealResponse, grants: GrantResponse[]) {
  server.use(
    http.get(`${API}/deals/deal-1`, () => ok(card)),
    http.get(`${API}/deals/deal-1/history`, () =>
      ok({ items: [], nextCursor: null }),
    ),
    http.get(`${API}/deals/deal-1/proposals`, () => ok(page([]))),
    http.get(`${API}/deals/deal-1/notes`, () => ok(page(NOTES))),
    http.get(`${API}/deals/deal-1/changes`, () =>
      ok({ items: CHANGES, nextCursor: null }),
    ),
    http.get(`${API}/references/deal-loss-reasons`, () => ok(page([]))),
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({
        dealNoteKind: [
          { code: 'NEED', labelRu: 'Потребность клиента' },
          { code: 'EXTERNAL_DATA', labelRu: 'Внешние данные' },
        ],
        dealStage: [
          { code: 'SECOND_CALL', labelRu: '1.6 Второй созвон' },
          { code: 'PROJECT_CALCULATION', labelRu: '1.4 Расчёт проекта' },
        ],
      }),
    ),
  );
  return renderWithProviders(
    <ReferencesProvider>
      <DealCard dealId="deal-1" onClose={vi.fn()} />
    </ReferencesProvider>,
    { session: sessionWithGrants(grants) },
  );
}

describe('DealCard', () => {
  it('РОП в своей сделке видит следующий этап и отказ', async () => {
    renderCard(deal({}), SALES_HEAD);
    expect(
      await screen.findByRole('button', { name: /Далее: 1.4 Расчёт проекта/ }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Отказ' })).toBeVisible();
    expect(screen.getByText('ТОО Кофейня')).toBeVisible();
  });

  it('на 1.7 без согласованного КП дальше не пускает — сначала финальное КП', async () => {
    renderCard(deal({ stage: 'FINAL_PROPOSAL' }), SALES_HEAD);
    expect(
      await screen.findByRole('button', { name: 'Зафиксировать финальное КП' }),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Далее/ }),
    ).not.toBeInTheDocument();
  });

  it('на согласовании договора отказа нет', async () => {
    renderCard(deal({ stage: 'CONTRACT_APPROVAL' }), SALES_HEAD);
    expect(await screen.findByText('ТОО Кофейня')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Отказ' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Далее/ }),
    ).not.toBeInTheDocument();
  });

  it('чтение всех продаж не даёт менять этапы', async () => {
    renderCard(deal({ responsibleUserId: 'someone-else' }), MANAGEMENT);
    expect(await screen.findByText('ТОО Кофейня')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: /Далее/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Отказ' }),
    ).not.toBeInTheDocument();
  });

  it('чужая сделка РОП: кнопок действий нет', async () => {
    renderCard(deal({ responsibleUserId: 'someone-else' }), SALES_HEAD);
    expect(await screen.findByText('ТОО Кофейня')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Изменить' }),
    ).not.toBeInTheDocument();
  });

  it('журнал выделяет внешние данные, история показывает было → стало словами', async () => {
    const { user } = renderCard(deal({ stage: 'SECOND_CALL' }), SALES_HEAD);
    expect(await screen.findByText('Смета подрядчика: 400 000')).toBeVisible();
    expect(screen.getByText('Внешние данные')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Добавить запись' }),
    ).toBeVisible();
    await user.click(screen.getByText('История сделки'));
    expect(await screen.findByText('Айгерим Нурлановна')).toBeVisible();
    expect(screen.getAllByText('1.4 Расчёт проекта').length).toBeGreaterThan(0);
  });
});
