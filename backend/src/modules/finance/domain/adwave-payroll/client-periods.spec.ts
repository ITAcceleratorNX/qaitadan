import { clientPeriodNumbers, type ClientPeriod } from './client-periods';

const p = (
  periodId: string,
  startsOn: string,
  endsOn: string,
  extra: Partial<ClientPeriod> = {},
): ClientPeriod => ({
  periodId,
  clientId: 'client',
  startsOn,
  endsOn,
  previousPeriodId: null,
  confirmedNo: null,
  ...extra,
});

describe('AdWave: номер периода клиента (стаж)', () => {
  it('первый период — 1, следующий продолжает цепочку по ID клиента', () => {
    const numbers = clientPeriodNumbers([
      p('1', '2026-09-01', '2026-09-30'),
      p('2', '2026-10-01', '2026-10-30', { previousPeriodId: '1' }),
      p('3', '2026-10-31', '2026-11-29', { previousPeriodId: '2' }),
    ]);
    expect([...numbers.values()]).toEqual([1, 2, 3]);
  });

  it('13: смена проекта (переименование) не обнуляет счётчик', () => {
    const numbers = clientPeriodNumbers([
      p('old', '2026-09-01', '2026-09-30', { confirmedNo: 17 }),
      p('new', '2026-10-01', '2026-10-30'),
    ]);
    expect(numbers.get('new')).toBe(18);
  });

  it('13: параллельные проекты клиента — номер неоднозначен', () => {
    const numbers = clientPeriodNumbers([
      p('a', '2026-11-20', '2026-12-19'),
      p('b', '2026-11-20', '2026-12-19'),
    ]);
    expect(numbers.get('a')).toBeNull();
    expect(numbers.get('b')).toBeNull();
  });

  it('несколько возможных предшественников — нужен ручной номер', () => {
    const numbers = clientPeriodNumbers([
      p('x', '2026-08-01', '2026-08-31', { confirmedNo: 2 }),
      p('y', '2026-08-01', '2026-08-31', {
        clientId: 'client',
        confirmedNo: 5,
      }),
      p('z', '2026-10-01', '2026-10-30'),
    ]);
    expect(numbers.get('z')).toBeNull();
  });

  it('подтверждённый номер важнее вычисленного; номер не зависит от порядка строк', () => {
    const rows = [
      p('2', '2026-10-01', '2026-10-30', {
        previousPeriodId: '1',
        confirmedNo: 57,
      }),
      p('1', '2026-09-01', '2026-09-30'),
    ];
    expect(clientPeriodNumbers(rows).get('2')).toBe(57);
    expect(clientPeriodNumbers([...rows].reverse()).get('2')).toBe(57);
  });
});
