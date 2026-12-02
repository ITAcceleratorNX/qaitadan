import {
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
