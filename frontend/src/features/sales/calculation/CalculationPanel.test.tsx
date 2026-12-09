import { screen } from '@testing-library/react';
import type {
  CalculationResponse,
  CalculationResultResponse,
  DealResponse,
} from '../../../shared/api/schema';
import { renderWithProviders, sessionWithGrants } from '../../../test/render';
import { API, http, ok, server } from '../../../test/server';
import { CalculationPanel } from './CalculationPanel';

const RESULT: CalculationResultResponse = {
  complete: true,
  problems: [],
  negativeMargin: false,
  totals: {
    price: '1800000.00',
    fotTotal: '802500.00',
    taxAmount: '54000.00',
    marginBeforeAdmin: '943500.00',
    adminShare: '618750.00',
    costTotal: '1475250.00',
    margin: '324750.00',
    marginPct: '18.04',
    breakEvenPrice: '1281437.13',
    formulaVersion: 'excel-v1',
  },
  // РОП: ставок и профиля сервер не отдаёт
  lines: [
    {
      projectRoleId: 'r1',
      roleName: 'SMM-специалист',
      participates: true,
      lineTotal: null,
      salary: null,
      plannedProjects: null,
      ratePerProject: null,
      fixedShare: null,
    },
  ],
  profile: null,
  calculatedAt: '2026-12-09T10:00:00Z',
  motivation: { configured: false, message: 'Условия мотивации не настроены' },
};
const version = (
  number: number,
  status: CalculationResponse['status'],
  result: CalculationResultResponse,
): CalculationResponse => ({
  id: `c${String(number)}`,
  dealId: 'deal-1',
  number,
  status,
  version: 1,
  createdAt: '2026-12-09T09:00:00Z',
  updatedAt: '2026-12-09T10:00:00Z',
  fixedAt: status === 'DRAFT' ? null : '2026-12-09T10:00:00Z',
  price: result.totals?.price ?? null,
  services: [],
  resources: [],
  result,
});
const DEAL = {
  id: 'deal-1',
  stage: 'SECOND_CALL',
  directionId: 'dir-1',
} as DealResponse;

function renderPanel(versions: CalculationResponse[], editable = true) {
  server.use(
    http.get(`${API}/deals/deal-1/calculation-context`, () =>
      ok({
        editable,
        profileAvailable: true,
        roles: [],
        motivation: RESULT.motivation,
      }),
    ),
    http.get(`${API}/deals/deal-1/calculations`, () => ok(versions)),
  );
  return renderWithProviders(<CalculationPanel deal={DEAL} />, {
    session: sessionWithGrants([
      {
        permission: 'deal.finance.read',
        scope: 'RESPONSIBLE',
        directionIds: null,
      },
    ]),
  });
}

describe('CalculationPanel', () => {
  it('показывает выбранную версию, историю для сравнения и отсутствие мотивации без нуля', async () => {
    const draft = version(2, 'DRAFT', {
      ...RESULT,
      complete: false,
      totals: null,
      problems: [
        {
          code: 'PRICE_REQUIRED',
          message: 'Укажите цену проекта для клиента больше нуля',
          projectRoleId: null,
          roleName: null,
        },
      ],
    });
    renderPanel([draft, version(1, 'FIXED', RESULT)]);
    expect(await screen.findByText(/Показан расчёт №1/)).toBeVisible();
    expect(screen.getByText('18,04%', { selector: 'dd' })).toBeVisible();
    expect(
      screen.getByText(/Мотивация РОП: Условия мотивации не настроены/),
    ).toBeVisible();
    expect(screen.getByText('История версий')).toBeVisible();
    expect(screen.getByText('Зафиксирован — выбран')).toBeVisible();
    // Строки без ставок РОП не видит
    expect(screen.queryByText('Ставка за проект')).not.toBeInTheDocument();
    // Право менять приходит в контексте отдельным запросом
    expect(
      await screen.findByRole('button', { name: 'Продолжить черновик' }),
    ).toBeVisible();
  });

  it('без права менять — только просмотр', async () => {
    renderPanel([version(1, 'FIXED', RESULT)], false);
    expect(await screen.findByText(/Показан расчёт №1/)).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
