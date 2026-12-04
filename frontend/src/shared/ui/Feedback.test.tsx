import { render, screen } from '@testing-library/react';
import { CardRow, EntityCard } from './EntityCard';
import { DirectionTag, EmptyState, StatusBadge } from './Feedback';

describe('StatusBadge', () => {
  it('подписан текстом, цвет — дополнение', () => {
    render(<StatusBadge tone="success">Активен</StatusBadge>);
    expect(screen.getByText('Активен')).toHaveClass(
      'status-badge',
      'tone-success',
    );
  });
});

describe('DirectionTag', () => {
  it('берёт цвет направления', () => {
    render(<DirectionTag name="Adwave" color="#1f6f8b" />);
    expect(
      screen.getByText('Adwave').style.getPropertyValue('--tag-color'),
    ).toBe('#1f6f8b');
  });

  it('без цвета остаётся нейтральной', () => {
    render(<DirectionTag name="Все направления" />);
    expect(
      screen.getByText('Все направления').style.getPropertyValue('--tag-color'),
    ).toBe('');
  });
});

describe('EmptyState', () => {
  it('объясняет, что случилось и что сделать', () => {
    render(
      <EmptyState
        title="Сотрудники не найдены"
        description="Измените поиск или сбросьте фильтры."
        action={<button type="button">Сбросить</button>}
      />,
    );
    expect(
      screen.getByRole('heading', { name: 'Сотрудники не найдены' }),
    ).toBeVisible();
    expect(
      screen.getByText('Измените поиск или сбросьте фильтры.'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'Сбросить' })).toBeVisible();
  });
});

describe('EntityCard', () => {
  it('показывает заголовок, метки, данные и действия', () => {
    render(
      <EntityCard
        title="Таргетированная реклама"
        direction={<DirectionTag name="Qaitadan" />}
        status={<StatusBadge>Архив</StatusBadge>}
        archived
        footer={<span>Ответственный</span>}
        actions={<button type="button">Изменить</button>}
      >
        <CardRow label="Цена">150 000 ₸</CardRow>
      </EntityCard>,
    );
    const card = screen.getByRole('article');
    expect(card).toHaveClass('is-archived');
    expect(
      screen.getByRole('heading', { name: 'Таргетированная реклама' }),
    ).toBeVisible();
    expect(screen.getByText('Qaitadan')).toBeVisible();
    expect(screen.getByText('Цена')).toBeVisible();
    expect(screen.getByText('150 000 ₸')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Изменить' })).toBeVisible();
  });

  it('без данных не рисует пустые блоки', () => {
    render(<EntityCard title="Пакет" />);
    const card = screen.getByRole('article');
    expect(card.querySelector('.entity-card-body')).toBeNull();
    expect(card.querySelector('.entity-card-actions')).toBeNull();
  });
});
