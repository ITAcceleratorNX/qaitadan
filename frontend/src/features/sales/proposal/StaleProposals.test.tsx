import { screen, within } from '@testing-library/react';
import type { DealResponse } from '../../../shared/api/schema';
import { page, renderWithProviders, sessionWith } from '../../../test/render';
import { API, http, ok, server } from '../../../test/server';
import { ReferencesProvider } from '../../references/ReferencesContext';
import { FinalProposalModal } from '../FinalProposalModal';
import { ProposalPanel } from './ProposalPanel';

const deal = {
  id: 'deal',
  stage: 'FINAL_PROPOSAL',
  status: 'OPEN',
} as DealResponse;
const session = sessionWith(['deal.read', 'deal.write', 'deal.finance.read']);
const proposal = {
  id: 'old',
  kind: 'FINAL',
  status: 'DRAFT',
  version: 1,
  versionNo: 1,
  number: 1,
  currency: 'KZT',
  totalAmount: '100000.00',
  createdAt: '2026-12-10T00:00:00Z',
  sourceCalculationId: 'old-calc',
};
beforeEach(() => {
  server.use(
    http.get(`${API}/deals/deal/calculations`, () =>
      ok([
        { id: 'old-calc', status: 'SUPERSEDED' },
        { id: 'new-calc', status: 'FIXED' },
      ]),
    ),
    http.get(`${API}/private-files`, () => ok(page([]))),
  );
});

it('не предлагает отправку и копирование КП из заменённого расчёта', async () => {
  server.use(
    http.get(`${API}/deals/deal/proposals`, () =>
      ok(
        page([
          proposal,
          {
            ...proposal,
            id: 'new',
            versionNo: 2,
            number: 2,
            sourceCalculationId: 'new-calc',
          },
        ]),
      ),
    ),
  );
  renderWithProviders(
    <ReferencesProvider>
      <ProposalPanel deal={deal} canWrite />
    </ReferencesProvider>,
    { session },
  );
  const hint = await screen.findByText(/Устаревшее КП: его расчёт заменён/);
  const old = hint.closest('li');
  if (!old) throw new Error('Нет строки старого КП');
  expect(
    within(old).queryByRole('button', { name: 'Отметить отправленным' }),
  ).not.toBeInTheDocument();
  expect(
    within(old).queryByRole('button', { name: 'Новая редакция' }),
  ).not.toBeInTheDocument();
  expect(
    within(old).getByRole('button', { name: 'Просмотр для клиента' }),
  ).toBeVisible();
  expect(
    await screen.findByRole('button', { name: 'Отметить отправленным' }),
  ).toBeVisible();
});

it('при подтверждении предлагает только отправленное КП из действующего расчёта', async () => {
  server.use(
    http.get(`${API}/deals/deal/proposals`, () =>
      ok(
        page([
          { ...proposal, status: 'SENT' },
          {
            ...proposal,
            id: 'new',
            status: 'SENT',
            versionNo: 2,
            number: 2,
            sourceCalculationId: 'new-calc',
          },
        ]),
      ),
    ),
  );
  const { user } = renderWithProviders(
    <FinalProposalModal deal={deal} onClose={() => undefined} />,
    { session },
  );
  await user.click(
    await screen.findByRole('button', { name: /Отправленная версия/ }),
  );
  expect(await screen.findByRole('option', { name: /№2/ })).toBeVisible();
  expect(screen.queryByRole('option', { name: /№1/ })).not.toBeInTheDocument();
});
