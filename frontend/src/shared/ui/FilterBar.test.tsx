import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { FilterBar, SearchField } from './FilterBar';

function Search() {
  const [value, setValue] = useState('');
  return (
    <SearchField label="Поиск по услугам" value={value} onChange={setValue} />
  );
}

describe('SearchField', () => {
  it('очищается кнопкой, которая есть только при введённом тексте', async () => {
    const user = userEvent.setup();
    render(<Search />);
    const input = screen.getByRole('searchbox', { name: 'Поиск по услугам' });
    expect(
      screen.queryByRole('button', { name: 'Очистить поиск' }),
    ).not.toBeInTheDocument();

    await user.type(input, 'таргет');
    await user.click(screen.getByRole('button', { name: 'Очистить поиск' }));

    expect(input).toHaveValue('');
    expect(
      screen.queryByRole('button', { name: 'Очистить поиск' }),
    ).not.toBeInTheDocument();
  });
});

describe('FilterBar', () => {
  it('показывает «Сбросить», только когда фильтры изменены', async () => {
    const onReset = vi.fn();
    const { rerender } = render(
      <FilterBar actions={<button type="button">Добавить</button>}>
        <span>Фильтры</span>
      </FilterBar>,
    );
    expect(screen.getByRole('button', { name: 'Добавить' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Сбросить' }),
    ).not.toBeInTheDocument();

    rerender(
      <FilterBar onReset={onReset}>
        <span>Фильтры</span>
      </FilterBar>,
    );
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Сбросить' }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
