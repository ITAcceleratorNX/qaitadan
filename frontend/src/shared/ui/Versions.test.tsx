import { render, screen, within } from '@testing-library/react';
import { NotSet, OrNotSet, VersionBadge, VersionHistory } from './Versions';

describe('«Не задано»', () => {
  it('отсутствие значения — не ноль', () => {
    render(
      <>
        <OrNotSet value={null} />
        <OrNotSet value="0" />
      </>,
    );
    expect(screen.getByText('Не задано')).toBeVisible();
    expect(screen.getByText('0')).toBeVisible();
  });

  it('пустая строка тоже не задана', () => {
    render(<OrNotSet value="" />);
    expect(screen.getByText('Не задано')).toBeVisible();
  });

  it('NotSet — отдельная метка', () => {
    render(<NotSet />);
    expect(screen.getByText('Не задано')).toHaveClass('not-set');
  });
});

describe('VersionBadge', () => {
  const period = { validFrom: '2026-12-01', validTo: '2026-12-31' };

  it.each([
    ['2026-12-15', 'Действует'],
    ['2026-11-01', 'Будущая'],
    ['2027-01-01', 'Завершена'],
  ])('на %s — «%s»', (on, label) => {
    render(<VersionBadge period={period} on={on} />);
    expect(screen.getByText(label)).toBeVisible();
  });
});

describe('VersionHistory', () => {
  it('показывает период, автора и основание каждой версии', () => {
    render(
      <VersionHistory
        on="2026-12-15"
        versions={[
          {
            id: 'b',
            validFrom: '2026-12-01',
            validTo: null,
            createdAt: '2026-11-30T05:00:00.000Z',
            createdByName: 'Тестовый CEO',
            reason: 'Пересмотр плана',
          },
          {
            id: 'a',
            validFrom: '2026-01-01',
            validTo: '2026-11-30',
            createdAt: '2025-12-30T05:00:00.000Z',
            createdByName: null,
            reason: null,
          },
        ]}
        renderBody={(version) => `Версия ${version.id}`}
      />,
    );
    const items = within(
      screen.getByRole('list', { name: 'История версий' }),
    ).getAllByRole('listitem');
    const [current, ended] = items;
    if (!current || !ended) throw new Error('expected two versions');
    expect(current).toHaveTextContent('с 01.12.2026, без даты окончания');
    expect(current).toHaveTextContent('Действует');
    expect(current).toHaveTextContent('Тестовый CEO');
    expect(current).toHaveTextContent('Основание: Пересмотр плана');
    expect(ended).toHaveTextContent('с 01.01.2026 по 30.11.2026');
    expect(ended).toHaveTextContent('Завершена');
    expect(within(ended).getAllByText('Не задано')).toHaveLength(2);
  });

  it('без версий — пустое состояние', () => {
    render(<VersionHistory versions={[]} renderBody={() => null} />);
    expect(screen.getByText('Версий ещё нет')).toBeVisible();
  });
});
