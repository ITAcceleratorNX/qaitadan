import { fireEvent, screen, within } from '@testing-library/react';
import { renderWithProviders, sessionWith } from '../../../test/render';
import { API, http, ok, server } from '../../../test/server';
import { TermDialog } from './TermDialog';

const MIDDLE = {
  id: 'scheme-middle',
  version: 1,
  name: 'Таргетолог Middle',
};
const template = [
  {
    code: 'FIXED',
    state: 'SET',
    amount: '30000.00',
    percent: null,
    serviceId: null,
  },
  {
    code: 'KPI_PERCENT',
    state: 'SET',
    amount: null,
    percent: '5.0000',
    serviceId: null,
  },
];
const empty = template.map((v) => ({
  ...v,
  state: 'NEEDS_CLARIFICATION',
  amount: null,
  percent: null,
}));

/** Схема действует с 01.12.2026: на более раннюю дату шаблона нет */
function proposals() {
  const dates: string[] = [];
  server.use(
    http.get(`${API}/employees/e-1/adwave-terms/proposal`, ({ request }) => {
      const date = new URL(request.url).searchParams.get('date') ?? '';
      dates.push(date);
      const known = date >= '2026-12-01';
      return ok({
        roleCode: 'TARGETOLOGIST',
        grade: 'MIDDLE',
        date,
        source: known ? 'TEMPLATE' : 'NONE',
        scheme: known ? MIDDLE : null,
        values: known ? template : empty,
      });
    }),
  );
  return dates;
}

function open() {
  renderWithProviders(
    <TermDialog
      employeeId="e-1"
      start={{ roleCode: 'TARGETOLOGIST', grade: 'MIDDLE', date: '2026-12-18' }}
      onClose={() => undefined}
    />,
    { session: sessionWith(['compensation.write']) },
  );
}
const dateInput = () => screen.getByLabelText('Действуют с');
const fixed = () => screen.queryByLabelText('Фиксированная часть, ₸');

describe('согласование условий AdWave: дата', () => {
  it('неполная дата не стирает значения и не уходит на сервер', async () => {
    const dates = proposals();
    open();
    expect(await screen.findByDisplayValue('30000.00')).toBeVisible();
    // Промежуточное значение при вводе года
    fireEvent.change(dateInput(), { target: { value: '0002-12-01' } });
    expect(fixed()).toHaveValue('30000.00');
    expect(
      screen.getByText(
        'Укажите дату полностью: значения шаблона подберутся на неё.',
      ),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Сохранить условия' }),
    ).toBeDisabled();
    expect(dates).not.toContain('0002-12-01');
  });

  it('ручная правка остаётся при смене даты', async () => {
    proposals();
    open();
    const input = await screen.findByDisplayValue('30000.00');
    fireEvent.change(input, { target: { value: '32000' } });
    fireEvent.change(dateInput(), { target: { value: '2026-12-01' } });
    expect(
      await screen.findByText(/Значения из шаблона «Таргетолог Middle»/),
    ).toBeVisible();
    expect(fixed()).toHaveValue('32000');
    expect(screen.getByText(/изменено вручную/)).toBeVisible();
  });

  it('на дату без шаблона значения требуют уточнения, а не подставляются', async () => {
    proposals();
    open();
    await screen.findByDisplayValue('30000.00');
    fireEvent.change(dateInput(), { target: { value: '2026-01-01' } });
    expect(
      await screen.findByText(/Опубликованного шаблона на дату нет/),
    ).toBeVisible();
    expect(fixed()).not.toBeInTheDocument();
    const dialog = screen.getByRole('dialog');
    expect(
      within(dialog).getAllByText('Требует уточнения').length,
    ).toBeGreaterThan(0);
  });
});
