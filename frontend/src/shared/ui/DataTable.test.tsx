import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataTable, RowActions, type Column } from './DataTable';

type Row = { id: string; name: string; price: string };

const ROWS: Row[] = [
  { id: 'a', name: 'Таргет', price: '150000.00' },
  { id: 'b', name: 'SMM', price: '90000.00' },
];

const COLUMNS: Column<Row>[] = [
  {
    key: 'name',
    header: 'Название',
    render: (row) => row.name,
    sortable: true,
  },
  { key: 'price', header: 'Цена', render: (row) => row.price, align: 'end' },
];

describe('DataTable', () => {
  it('показывает строки в подписанной области', () => {
    render(
      <DataTable
        label="Услуги"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        empty={<p>Пусто</p>}
      />,
    );
    const table = within(screen.getByRole('region', { name: 'Услуги' }));
    expect(table.getAllByRole('row')).toHaveLength(3);
    expect(table.getByRole('cell', { name: '150000.00' })).toHaveClass(
      'align-end',
    );
    expect(table.queryByText('Действия')).not.toBeInTheDocument();
  });

  it('вместо пустой таблицы показывает пустое состояние', () => {
    render(
      <DataTable
        label="Услуги"
        columns={COLUMNS}
        rows={[]}
        rowKey={(row) => row.id}
        empty={<p>Услуг пока нет</p>}
      />,
    );
    expect(screen.getByText('Услуг пока нет')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('пока данные загружаются, показывает загрузку', () => {
    render(
      <DataTable
        label="Услуги"
        columns={COLUMNS}
        rows={[]}
        rowKey={(row) => row.id}
        loading
        empty={<p>Услуг пока нет</p>}
      />,
    );
    expect(screen.getByText(/Загрузка/)).toBeVisible();
    expect(screen.queryByText('Услуг пока нет')).not.toBeInTheDocument();
  });

  it('сообщает о сортировке и показывает её направление', async () => {
    const onSort = vi.fn();
    render(
      <DataTable
        label="Услуги"
        columns={COLUMNS}
        rows={ROWS}
        rowKey={(row) => row.id}
        empty={null}
        sort={{ key: 'name', direction: 'asc' }}
        onSort={onSort}
      />,
    );
    expect(
      screen.getByRole('columnheader', { name: 'Название' }),
    ).toHaveAttribute('aria-sort', 'ascending');
    expect(
      screen.getByRole('columnheader', { name: 'Цена' }),
    ).not.toHaveAttribute('aria-sort');

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Название' }));
    expect(onSort).toHaveBeenCalledWith('name');
  });

  it('показывает действия строки', async () => {
    const onArchive = vi.fn();
    render(
      <DataTable
        label="Услуги"
        columns={COLUMNS}
        rows={ROWS.slice(0, 1)}
        rowKey={(row) => row.id}
        empty={null}
        actions={() => (
          <RowActions
            actions={[{ label: 'В архив', onClick: onArchive, danger: true }]}
          />
        )}
      />,
    );
    expect(screen.getByText('Действия')).toHaveClass('visually-hidden');
    const archive = screen.getByRole('button', { name: 'В архив' });
    expect(archive).toHaveClass('text-danger');
    await userEvent.setup().click(archive);
    expect(onArchive).toHaveBeenCalledTimes(1);
  });

  it('больше двух действий: первое на виду, остальные — в меню «⋯»', async () => {
    const user = userEvent.setup();
    const onPay = vi.fn();
    render(
      <RowActions
        actions={[
          { label: 'Изменить', onClick: vi.fn() },
          { label: 'Оплата', onClick: onPay },
          { label: 'В архив', onClick: vi.fn(), danger: true },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Изменить' })).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Оплата' }),
    ).not.toBeInTheDocument();

    const more = screen.getByRole('button', { name: 'Ещё действия' });
    await user.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Оплата' })).toHaveFocus();
    expect(screen.getByRole('menuitem', { name: 'В архив' })).toHaveClass(
      'is-danger',
    );

    // Escape закрывает меню и возвращает фокус на кнопку
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(more).toHaveFocus();

    await user.click(more);
    await user.click(screen.getByRole('menuitem', { name: 'Оплата' }));
    expect(onPay).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('без доступных действий ничего не рисует', () => {
    const { container } = render(<RowActions actions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
