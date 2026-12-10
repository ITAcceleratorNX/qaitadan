import {
  eventTiming,
  assertEventDates,
  assertStrategySession,
  assertEventOpen,
  assertEventCompletion,
  assertEventParticipant,
  assertChannel,
} from './event-policy';
describe('Календарь и ссылки на чаты', () => {
  it('сравнивает моменты с разными смещениями, допускает событие без окончания', () => {
    expect(() => {
      assertEventDates('2026-12-02T23:00:00+05:00', '2026-12-02T19:00:00Z');
    }).not.toThrow();
    expect(() => {
      assertEventDates('2026-12-02T20:00:00Z', '2026-12-02T23:00:00+05:00');
    }).toThrow();
    expect(() => {
      assertEventDates('2026-12-02T20:00:00Z', null);
    }).not.toThrow();
  });
  it('CEO или назначенный маркетолог согласуют дату только нужного направлению события', () => {
    expect(() => {
      assertStrategySession(true, true, false);
    }).not.toThrow();
    expect(() => {
      assertStrategySession(true, false, true);
    }).not.toThrow();
    expect(() => {
      assertStrategySession(true, false, false);
    }).toThrow();
    expect(() => {
      assertStrategySession(false, true, true);
    }).toThrow();
  });
  it('дату сначала согласуют, завершённое и отменённое событие не меняют', () => {
    expect(() => {
      assertEventOpen('PLANNED');
    }).not.toThrow();
    expect(() => {
      assertEventOpen('CONFIRMED');
    }).not.toThrow();
    expect(() => {
      assertEventOpen('COMPLETED');
    }).toThrow();
    expect(() => {
      assertEventOpen('CANCELLED');
    }).toThrow();
    expect(() => {
      assertEventCompletion('CONFIRMED');
    }).not.toThrow();
    expect(() => {
      assertEventCompletion('PLANNED');
    }).toThrow();
  });
  it('участник имеет ровно одну идентичность', () => {
    expect(() => {
      assertEventParticipant({ userId: 'u' });
    }).not.toThrow();
    expect(() => {
      assertEventParticipant({ employeeId: 'e' });
    }).not.toThrow();
    expect(() => {
      assertEventParticipant({ contactId: 'c' });
    }).not.toThrow();
    expect(() => {
      assertEventParticipant({});
    }).toThrow();
    expect(() => {
      assertEventParticipant({ userId: 'u', employeeId: 'e' });
    }).toThrow();
  });
  it('ссылка или внешний идентификатор обязательны, пустая строка не считается адресом', () => {
    expect(() => {
      assertChannel({});
    }).toThrow();
    expect(() => {
      assertChannel({ url: '  ' });
    }).toThrow();
    expect(() => {
      assertChannel({ url: 'https://t.me/chat' });
    }).not.toThrow();
    expect(() => {
      assertChannel({ externalId: '-12345' });
    }).not.toThrow();
  });
});

describe('eventTiming: событие на целый день (ADR-27 D9)', () => {
  it('дни целиком — полночь первого дня и полночь после последнего в Алматы', () => {
    expect(
      eventTiming({
        allDay: true,
        startsOn: '2026-12-15',
        endsOn: '2026-12-16',
      }),
    ).toEqual({
      allDay: true,
      startsAt: '2026-12-14T19:00:00.000Z',
      endsAt: '2026-12-16T19:00:00.000Z',
    });
  });
  it('один день, если конец не указан', () => {
    expect(eventTiming({ startsOn: '2026-12-15' })?.endsAt).toBe(
      '2026-12-15T19:00:00.000Z',
    );
  });
  it('точное время остаётся как есть', () => {
    expect(
      eventTiming({ startsAt: '2026-12-15T05:00:00.000Z', endsAt: null }),
    ).toEqual({
      allDay: false,
      startsAt: '2026-12-15T05:00:00.000Z',
      endsAt: null,
    });
  });
  it('нет времени — правка без переноса', () => {
    expect(eventTiming({})).toBeNull();
  });
  it.each([
    [
      'оба способа сразу',
      { startsAt: '2026-12-15T05:00:00Z', startsOn: '2026-12-15' },
    ],
    ['целый день без первого дня', { allDay: true }],
    [
      'целый день с точным временем',
      { allDay: true, startsAt: '2026-12-15T05:00:00Z' },
    ],
    ['конец раньше начала', { startsOn: '2026-12-15', endsOn: '2026-12-14' }],
    ['не целый день без времени', { allDay: false }],
    ['не целый день с днями', { allDay: false, startsOn: '2026-12-15' }],
  ] as const)('%s — EVENT_DATES_INVALID', (_name, fields) => {
    expect(() => eventTiming(fields)).toThrow('EVENT_DATES_INVALID');
  });
});
