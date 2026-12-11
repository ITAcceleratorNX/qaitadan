import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { DateTimeInput } from './DateTimeInput';

function Field({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <DateTimeInput label="Созвон" value={value} onValueChange={setValue} />
      <output>{value || 'пусто'}</output>
    </>
  );
}

it('дата из календаря и время дают значение как у datetime-local', async () => {
  const user = userEvent.setup();
  render(<Field initial="2026-12-22T10:00" />);
  expect(screen.getByLabelText('Созвон')).toHaveValue('2026-12-22');
  expect(screen.getByLabelText('Созвон: время')).toHaveValue('10:00');

  await user.click(
    screen.getByRole('button', { name: 'Открыть календарь: Созвон' }),
  );
  const calendar = within(screen.getByRole('dialog', { name: 'Созвон' }));
  await user.click(calendar.getByText('23', { selector: 'button' }));
  expect(screen.getByRole('status')).toHaveTextContent('2026-12-23T10:00');

  fireEvent.change(screen.getByLabelText('Созвон: время'), {
    target: { value: '14:30' },
  });
  expect(screen.getByRole('status')).toHaveTextContent('2026-12-23T14:30');
});

it('время без даты не уходит в значение, но остаётся до выбора даты', () => {
  render(<Field />);
  fireEvent.change(screen.getByLabelText('Созвон: время'), {
    target: { value: '09:15' },
  });
  expect(screen.getByRole('status')).toHaveTextContent('пусто');
  expect(screen.getByLabelText('Созвон: время')).toHaveValue('09:15');

  fireEvent.change(screen.getByLabelText('Созвон'), {
    target: { value: '2026-12-24' },
  });
  expect(screen.getByRole('status')).toHaveTextContent('2026-12-24T09:15');
});
