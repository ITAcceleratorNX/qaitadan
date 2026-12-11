import { percent, prolongationRate, remaining } from './analytics-rates';

describe('Показатели аналитики (ТЗ «Пролонгация и аналитика» §5, §7)', () => {
  it('3 продления, 1 непродление, 2 ожидающих → 75 %: ожидающие не в знаменателе', () => {
    expect(prolongationRate(3, 1)).toBe('75.0');
  });
  it('без зафиксированных итогов доли нет («—»), а не 0 %', () => {
    expect(prolongationRate(0, 0)).toBeNull();
  });
  it('план 10 роликов, принято 2 → 20 %, остаток 8', () => {
    expect(percent('2', '10')).toBe('20.0');
    expect(remaining('10', '2')).toBe('8');
  });
  it('нулевой или неизвестный план — «—»; перевыполнение не даёт отрицательный остаток', () => {
    expect(percent('2', '0')).toBeNull();
    expect(percent('2', null)).toBeNull();
    expect(remaining(null, '2')).toBeNull();
    expect(remaining('3', '5')).toBe('0');
  });
});
