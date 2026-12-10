import { StatusBadge } from '../../shared/ui/Feedback';
import { useReferences } from '../references/ReferencesContext';
import type { CalendarEvent } from './api';
import { groupByDay, timeOf } from './days';
import { EVENT_TONE } from './EventDetails';

const dayTitle = new Intl.DateTimeFormat('ru-KZ', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});

/** Повестка по дням (ADR-27 D9): только дни, в которых есть события. */
export function AgendaView({
  events,
  period,
  onOpen,
}: {
  events: readonly CalendarEvent[];
  period: { first: string; last: string };
  onOpen: (event: CalendarEvent) => void;
}) {
  const { label } = useReferences();
  return (
    <div className="agenda">
      {groupByDay(events, period).map(([day, items]) => (
        <section key={day} className="agenda-day" aria-label={day}>
          <h3>{dayTitle.format(new Date(`${day}T00:00:00Z`))}</h3>
          <ol>
            {items.map((event) => (
              <li key={event.id} className="agenda-event">
                <span className="muted-line">
                  {event.allDay
                    ? 'Весь день'
                    : `${timeOf(event.startsAt)}${event.endsAt ? `–${timeOf(event.endsAt)}` : ''}`}
                </span>
                <span>
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => {
                      onOpen(event);
                    }}
                  >
                    {event.title}
                  </button>
                  {event.projectName && (
                    <div className="muted-line">{event.projectName}</div>
                  )}
                </span>
                <StatusBadge tone={EVENT_TONE[event.status]}>
                  {label('eventStatus', event.status)}
                </StatusBadge>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
