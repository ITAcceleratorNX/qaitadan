import { DEFAULT_COMPLEXITY_SCALE } from './complexity-scale';

describe('Шкала сложности для нового направления', () => {
  it('пять уровней по порядку с разными названиями', () => {
    expect(DEFAULT_COMPLEXITY_SCALE.map(({ level }) => level)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(new Set(DEFAULT_COMPLEXITY_SCALE.map(({ name }) => name)).size).toBe(
      5,
    );
  });
});
