import { completion, normStatus, worstStatus } from './workload-policy';

describe('Загрузка: сравнение с нормативом (ТЗ задач §8)', () => {
  const range = { value: null, minValue: '2', maxValue: '4' };
  it.each([
    ['5', range, 'OVER_NORM'],
    ['4', range, 'OK'],
    ['2', range, 'OK'],
    ['1', range, 'UNDER_NORM'],
    ['3', { value: '3', minValue: null, maxValue: null }, 'OK'],
    ['3.5', { value: '3', minValue: null, maxValue: null }, 'OVER_NORM'],
    ['3', null, 'NOT_SET'],
    [null, range, 'NOT_APPLICABLE'],
  ] as const)('%s при нормативе %j — %s', (actual, norm, status) => {
    expect(normStatus(actual, norm)).toBe(status);
  });
  it('в списке важнее превышение, затем недогрузка', () => {
    expect(worstStatus(['OK', 'UNDER_NORM', 'OVER_NORM'])).toBe('OVER_NORM');
    expect(worstStatus(['NOT_SET', 'OK'])).toBe('OK');
    expect(worstStatus([])).toBe('NOT_SET');
  });
  it('процент исполнения только при положительном плане', () => {
    expect(completion('2', '10')).toBe('20');
    expect(completion('1', '3')).toBe('33.3');
    expect(completion('1', '0')).toBeNull();
  });
});
