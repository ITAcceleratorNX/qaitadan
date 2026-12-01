import { startPeriod } from './validity-period';

const period = (validFrom: string, validTo: string | null) => ({
  validFrom,
  validTo,
});

describe('startPeriod', () => {
  it('первое значение действует бессрочно', () => {
    expect(startPeriod([], '2026-12-01')).toEqual({
      interrupted: null,
      validTo: null,
    });
  });

  it('прежнее бессрочное значение заканчивается накануне, в том числе через границу года', () => {
    const current = period('2026-01-01', null);

    expect(startPeriod([current], '2027-01-01')).toEqual({
      interrupted: { period: current, endsOn: '2026-12-31' },
      validTo: null,
    });
  });

  it('значение задним числом действует до начала следующего', () => {
    const first = period('2026-01-01', '2026-05-31');
    const second = period('2026-06-01', '2026-11-30');
    const third = period('2026-12-01', null);

    expect(startPeriod([third, first, second], '2026-03-01')).toEqual({
      interrupted: { period: first, endsOn: '2026-02-28' },
      validTo: '2026-05-31',
    });
  });

  it('значение раньше всех остальных ничего не прерывает', () => {
    expect(startPeriod([period('2026-06-01', null)], '2026-01-01')).toEqual({
      interrupted: null,
      validTo: '2026-05-31',
    });
  });

  it('последний день периода ещё входит в него, следующий — уже нет', () => {
    const ended = period('2026-01-01', '2026-05-31');

    expect(startPeriod([ended], '2026-05-31').interrupted).toEqual({
      period: ended,
      endsOn: '2026-05-30',
    });
    expect(startPeriod([ended], '2026-06-01').interrupted).toBeNull();
  });

  it('значение с той же датой начала не прерывает: повтор отклонит ограничение БД', () => {
    expect(startPeriod([period('2026-06-01', null)], '2026-06-01')).toEqual({
      interrupted: null,
      validTo: null,
    });
  });
});
