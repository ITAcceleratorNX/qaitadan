import { screen, waitFor } from '@testing-library/react';
import type { DealResponse } from '../../../shared/api/schema';
import {
  renderWithProviders,
  sessionWithGrants,
  page,
} from '../../../test/render';
import { API, http, ok, server } from '../../../test/server';
import { ReferencesProvider } from '../../references/ReferencesContext';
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

it.each([
  ['proposal', true],
  ['other', false],
] as const)(
  'общее КП можно отправить только с файлом своей редакции (%s)',
  async (proposalId, ready) => {
    server.use(
      http.get(`${API}/deals/deal/proposals`, () =>
        ok(
          page([
            {
              ...proposal,
              kind: 'GENERAL',
              status: 'DRAFT',
              sourceCalculationId: null,
            },
          ]),
        ),
      ),
      http.get(`${API}/private-files`, () =>
        ok(
          page([
            {
              id: 'attachment',
              fileName: 'offer.pdf',
              type: 'PROPOSAL',
              proposalId,
            },
          ]),
        ),
      ),
    );
    renderWithProviders(
      <ReferencesProvider>
        <ProposalPanel deal={{ ...deal, stage: 'QUALIFICATION' }} canWrite />
      </ReferencesProvider>,
      { session },
    );
    const send = await screen.findByRole('button', {
      name: 'Отметить отправленным',
    });
    if (ready)
      await waitFor(() => {
        expect(send).toBeEnabled();
      });
    else {
      expect(
        await screen.findByText(/Прикрепите файл этой версии/),
      ).toBeVisible();
      expect(send).toBeDisabled();
    }
  },
);
