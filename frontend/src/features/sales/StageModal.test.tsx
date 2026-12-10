import { screen, waitFor } from '@testing-library/react';
import type { DealResponse } from '../../shared/api/schema';
import { renderWithProviders, sessionWith } from '../../test/render';
import { API, http, ok, server } from '../../test/server';
import { ReferencesProvider } from '../references/ReferencesContext';
import { StageModal } from './StageModal';

function setup() {
  const onClose = vi.fn();
  const notes: unknown[] = [];
  const stages: unknown[] = [];
  server.use(
    http.post(`${API}/deals/deal-1/notes`, async ({ request }) => {
      notes.push(await request.json());
      return ok({ id: 'note-1' });
    }),
    http.post(`${API}/deals/deal-1/stage`, async ({ request }) => {
      stages.push(await request.json());
      return ok({ id: 'deal-1', stage: 'SECOND_CALL', version: 4 });
    }),
  );
  const result = renderWithProviders(
    <ReferencesProvider>
      <StageModal
        deal={
          {
            id: 'deal-1',
            stage: 'INDIVIDUAL_PROPOSAL',
            directionId: 'd-1',
            version: 3,
          } as DealResponse
        }
        to="SECOND_CALL"
        onClose={onClose}
      />
    </ReferencesProvider>,
    { session: sessionWith(['deal.read', 'deal.write']) },
  );
  return { ...result, onClose, notes, stages };
}

describe('Переход после индивидуального КП', () => {
  it('КП из CRM не создаёт ложную запись внешних данных', async () => {
    const { user, onClose, notes, stages } = setup();
    await user.click(await screen.findByRole('button', { name: 'Перевести' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(notes).toEqual([]);
    expect(stages).toEqual([{ version: 3, stage: 'SECOND_CALL' }]);
  });
  it('внешнее КП требует описание и сохраняет его отдельной записью', async () => {
    const { user, onClose, notes, stages } = setup();
    await user.click(
      await screen.findByRole('checkbox', { name: 'КП подготовлено вне CRM' }),
    );
    await user.click(screen.getByRole('button', { name: 'Перевести' }));
    expect(await screen.findByText('Заполните поле')).toBeVisible();
    expect(stages).toEqual([]);
    await user.type(
      screen.getByRole('textbox', { name: /Что отправлено клиенту/ }),
      'Внешнее КП: согласован состав работ',
    );
    await user.click(screen.getByRole('button', { name: 'Перевести' }));
    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(notes).toEqual([
      { kind: 'EXTERNAL_DATA', text: 'Внешнее КП: согласован состав работ' },
    ]);
    expect(stages).toEqual([{ version: 3, stage: 'SECOND_CALL' }]);
  });
});

it.each(['INDIVIDUAL_PROPOSAL', 'FINAL_PROPOSAL'] as const)(
  'черновик расчёта не открывает переход на %s',
  async (to) => {
    server.use(
      http.get(`${API}/deals/deal-1/calculations`, () =>
        ok([{ id: 'draft', status: 'DRAFT' }]),
      ),
    );
    renderWithProviders(
      <ReferencesProvider>
        <StageModal
          deal={
            {
              id: 'deal-1',
              directionId: 'd',
              stage:
                to === 'FINAL_PROPOSAL' ? 'SECOND_CALL' : 'PROJECT_CALCULATION',
            } as DealResponse
          }
          to={to}
          onClose={vi.fn()}
        />
      </ReferencesProvider>,
      { session: sessionWith(['deal.write', 'deal.finance.read']) },
    );
    expect(
      await screen.findByText('Перед переходом зафиксируйте расчёт проекта.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Перевести' })).toBeDisabled();
  },
);
