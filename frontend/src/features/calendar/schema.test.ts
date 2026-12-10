import { scheduleBody, scheduleDefaults, scheduleSchema } from './schema';

describe('дата стратсессии', () => {
  it('точное время уходит со смещением агентства, дни — без времени', () => {
    const timed = scheduleSchema.parse({
      ...scheduleDefaults(),
      startsAt: '2026-12-10T14:00',
      endsAt: '2026-12-10T16:00',
    });
    expect(scheduleBody(timed)).toEqual({
      title: 'Стратсессия',
      locationOrUrl: null,
      allDay: false,
      startsAt: '2026-12-10T14:00:00+05:00',
      endsAt: '2026-12-10T16:00:00+05:00',
    });
    const days = scheduleSchema.parse({
      ...scheduleDefaults(),
      allDay: true,
      startsOn: '2026-12-10',
    });
    expect(scheduleBody(days)).toEqual({
      title: 'Стратсессия',
      locationOrUrl: null,
      allDay: true,
      startsOn: '2026-12-10',
      endsOn: null,
    });
  });
  it('окончание раньше начала не проходит', () => {
    expect(
      scheduleSchema.safeParse({
        ...scheduleDefaults(),
        startsAt: '2026-12-10T14:00',
        endsAt: '2026-12-10T13:00',
      }).success,
    ).toBe(false);
  });
});
