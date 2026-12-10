import { DEFAULT_COMPLEXITY_SCALE } from './complexity-scale';

describe('Шкала сложности для нового направления', () => {
  it('три уровня по порядку: низкая, средняя, высокая', () => {
    expect(DEFAULT_COMPLEXITY_SCALE).toEqual([
      { level: 1, name: 'Низкая' },
      { level: 2, name: 'Средняя' },
      { level: 3, name: 'Высокая' },
    ]);
  });
});
