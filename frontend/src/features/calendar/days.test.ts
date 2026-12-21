import type { CalendarEvent } from './api';
import {
  eventDays,
  fromLocalInput,
  groupByDay,
  periodOf,
  rangeOf,
  toLocalInput,
  whenText,
} from './days';

const event = (overrides: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'ev',
  title: 'Стратсессия',
  type: 'STRATEGY_SESSION',
  status: 'PLANNED',
  projectId: 'p',
  projectName: 'Проект',
  projectLinked: true,
  dealId: null,
  startsAt: '2026-12-10T09:00:00.000Z',
  endsAt: '2026-12-10T11:00:00.000Z',
  allDay: false,
  startsOn: null,
  endsOn: null,
  locationOrUrl: null,
  taskId: null,
  approverUserId: null,
  approvedById: null,
  approvedAt: null,
  cancelReason: null,
  version: 1,
  createdById: 'u',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  participants: [],
  ...overrides,
});

describe('дни календаря', () => {
  it('неделя — с понедельника, месяц — целиком; запрос — в поясе агентства', () => {
    expect(periodOf('2026-12-10', 'week')).toEqual({
      first: '2026-12-07',
      last: '2026-12-13',
    });
    expect(periodOf('2026-02-14', 'month')).toEqual({
      first: '2026-02-01',
      last: '2026-02-28',
    });
    expect(rangeOf({ first: '2026-12-07', last: '2026-12-13' })).toEqual({
      from: '2026-12-07T00:00:00+05:00',
      to: '2026-12-14T00:00:00+05:00',
    });
  });

  it('время события — по Алматы; полночь окончания относится к прошлому дню', () => {
    expect(whenText(event({}))).toBe('10.12.2026, 14:00–16:00');
    const late = event({
      startsAt: '2026-12-10T18:30:00.000Z', // 23:30 по Алматы
      endsAt: '2026-12-10T19:00:00.000Z', // полночь
    });
    expect(eventDays(late)).toEqual({
      first: '2026-12-10',
      last: '2026-12-10',
    });
  });

  it('событие на несколько дней попадает в каждый свой день периода', () => {
    const offsite = event({
      allDay: true,
      startsOn: '2026-12-06',
      endsOn: '2026-12-08',
    });
    const days = groupByDay([offsite], {
      first: '2026-12-07',
      last: '2026-12-13',
    });
    expect(days.map(([day]) => day)).toEqual(['2026-12-07', '2026-12-08']);
    expect(whenText(offsite)).toBe('06.12.2026 — 08.12.2026, весь день');
  });

  it('поле времени и момент — туда и обратно', () => {
    expect(toLocalInput('2026-12-10T09:00:00.000Z')).toBe('2026-12-10T14:00');
    expect(fromLocalInput('2026-12-10T14:00')).toBe(
      '2026-12-10T14:00:00+05:00',
    );
  });
});
