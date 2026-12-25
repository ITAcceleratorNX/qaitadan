import { assertScopeAllocation, scopeRemainder } from './scope-allocation';
const period = { startsOn: '2026-12-01', endsOn: '2026-12-31' };
const span = (
  volume: string | null,
  from = '2026-12-01',
  to: string | null = null,
  accepted = '0',
) => ({ volume, validFrom: from, validTo: to, accepted });
describe('Распределение объёмов по непересекающимся срокам', () => {
  it('замена использует тот же объём после исключительной даты закрытия', () => {
    expect(() => {
      assertScopeAllocation('8', 'unit', period, [
        span('8', '2026-12-01', '2026-12-15'),
        span('8', '2026-12-15'),
      ]);
    }).not.toThrow();
  });
  it('принятое прежним исполнителем занято и после замены: новому — только остаток', () => {
    const editors = (next: string) => [
      span('12', '2026-12-01', '2026-12-16', '9'),
      span('8'),
      span(next, '2026-12-16'),
    ];
    expect(() => {
      assertScopeAllocation('20', 'unit', period, editors('3'));
    }).not.toThrow();
    expect(() => {
      assertScopeAllocation('20', 'unit', period, editors('4'));
    }).toThrow();
    expect(scopeRemainder('20', period, editors('3'))).toEqual({
      allocatedVolume: '20',
      unallocatedVolume: '0',
    });
  });
  it('принятое после ухода из проекта до начала периода тоже занимает объём', () => {
    expect(
      scopeRemainder('8', period, [span('8', '2026-11-01', '2026-11-20', '2')]),
    ).toEqual({ allocatedVolume: '2', unallocatedVolume: '6' });
  });
  it('проверяет одновременный максимум, включая будущие назначения', () => {
    expect(() => {
      assertScopeAllocation('8', 'unit', period, [span('4'), span('4')]);
    }).not.toThrow();
    expect(() => {
      assertScopeAllocation('8', 'unit', period, [
        span('4'),
        span('4.001', '2026-12-30'),
      ]);
    }).toThrow();
  });
  it('ограничивает интервал рамкой периода и пропускает пустые и не заданные объёмы', () => {
    expect(() => {
      assertScopeAllocation('8', 'unit', period, [
        span('100', '2026-11-01', '2026-12-01'),
        span('100', '2027-01-01'),
        span('1', '2026-12-15', '2026-12-15'),
        span(null),
      ]);
    }).not.toThrow();
  });
  it.each([
    [null, 'unit', '1'],
    ['8', null, '1'],
    ['8', 'unit', '0'],
    ['8', 'unit', '-1'],
  ] as const)(
    'отклоняет противоречивый объём %s/%s/%s',
    (planned, unit, volume) => {
      expect(() => {
        assertScopeAllocation(planned, unit, period, [span(volume)]);
      }).toThrow();
    },
  );
  it('не считает незаданный объём превышением даже без единицы', () => {
    expect(() => {
      assertScopeAllocation(null, null, period, [span(null)]);
    }).not.toThrow();
  });
});
