import { specializationKey } from './specialization-name';

describe('specializationKey', () => {
  it.each([
    ['SMM', 'smm'],
    ['Монтажёр', 'монтажер'],
    ['ЁЛКА', 'елка'],
  ])('%s и %s — одно и то же', (a, b) => {
    expect(specializationKey(a)).toBe(specializationKey(b));
  });

  it('разные названия не совпадают', () => {
    expect(specializationKey('Дизайнер')).not.toBe(
      specializationKey('Веб-дизайнер'),
    );
  });
});
