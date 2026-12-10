import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DateInput } from './DateInput';
import { Modal } from './Modal';

function Field() {
  const [date, setDate] = useState('2026-12-10');
  return (
    <DateInput
      label="Дата начала"
      value={date}
      min="2026-12-10"
      max="2026-12-15"
      onValueChange={setDate}
    />
  );
}

it('учитывает границы периода и записывает выбранный день без часового сдвига', async () => {
  const user = userEvent.setup();
  render(<Field />);
  await user.click(
    screen.getByRole('button', { name: 'Открыть календарь: Дата начала' }),
  );
  const calendar = within(screen.getByRole('dialog', { name: 'Дата начала' }));
  expect(calendar.getByText('9', { selector: 'button' })).toBeDisabled();
  expect(calendar.getByText('16', { selector: 'button' })).toBeDisabled();
  await user.click(calendar.getByText('15', { selector: 'button' }));
  expect(screen.getByLabelText('Дата начала')).toHaveValue('2026-12-15');
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('закрывает только календарь внутри формы и сохраняет ручной ввод', async () => {
  const user = userEvent.setup();
  const close = vi.fn();
  render(
    <Modal title="Редакция" onClose={close}>
      <Field />
    </Modal>,
  );
  await user.click(
    screen.getByRole('button', { name: 'Открыть календарь: Дата начала' }),
  );
  fireEvent(
    screen.getByRole('dialog', { name: 'Дата начала' }),
    new Event('cancel', { bubbles: true, cancelable: true }),
  );
  expect(close).not.toHaveBeenCalled();
  const input = within(
    screen.getByRole('dialog', { name: 'Редакция' }),
  ).getByLabelText('Дата начала');
  fireEvent.change(input, { target: { value: '2026-12-12' } });
  expect(input).toHaveValue('2026-12-12');
});
