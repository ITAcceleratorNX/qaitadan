import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { today } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/Feedback';
import { PageHeader } from '../../shared/ui/PageHeader';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { EVENTS_KEY, eventsApi, type CalendarEvent } from './api';
import { AgendaView } from './AgendaView';
import { addDays, addMonths, periodOf, rangeOf, type Scale } from './days';
import { EventModal } from './EventModal';

const monthTitle = new Intl.DateTimeFormat('ru-KZ', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const date = (day: string) => day.split('-').reverse().join('.');

/**
 * Календарь (ТЗ проектов §6, §8; ADR-27 D9): повестка недели или месяца поверх
 * `GET /events`. По умолчанию — события, где пользователь участник; «Все доступные» —
 * события проектов из его области.
 */
export default function CalendarPage() {
  const [scale, setScale] = useState<Scale>('week');
  const [anchor, setAnchor] = useState(today);
  const [mine, setMine] = useState(true);
  const [open, setOpen] = useState<CalendarEvent>();
  const period = periodOf(anchor, scale);
  const events = useQuery({
    queryKey: [...EVENTS_KEY, 'range', period.first, period.last, mine],
    queryFn: ({ signal }) =>
      eventsApi.range({ ...rangeOf(period), mine }, signal),
  });
  const shift = (step: number) => {
    setAnchor(
      scale === 'week' ? addDays(anchor, 7 * step) : addMonths(anchor, step),
    );
  };
  const title =
    scale === 'week'
      ? `${date(period.first)} — ${date(period.last)}`
      : monthTitle.format(new Date(`${period.first}T00:00:00Z`));
  return (
    <>
      <PageHeader
        title="Календарь"
        description="Встречи и стратсессии. Время — по Алматы."
      />
      <div className="calendar-toolbar">
        <div className="button-row">
          <Button
            size="sm"
            variant="secondary"
            aria-label="Назад"
            onClick={() => {
              shift(-1);
            }}
          >
            ←
          </Button>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setAnchor(today());
            }}
          >
            Сегодня
          </Button>
          <Button
            size="sm"
            variant="secondary"
            aria-label="Вперёд"
            onClick={() => {
              shift(1);
            }}
          >
            →
          </Button>
        </div>
        <strong aria-live="polite">{title}</strong>
        <div className="button-row" role="group" aria-label="Масштаб">
          {(['week', 'month'] as const).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={scale === value ? 'primary' : 'secondary'}
              aria-pressed={scale === value}
              onClick={() => {
                setScale(value);
              }}
            >
              {value === 'week' ? 'Неделя' : 'Месяц'}
            </Button>
          ))}
        </div>
        <label className="check-line">
          <input
            type="checkbox"
            checked={mine}
            onChange={(event) => {
              setMine(event.target.checked);
            }}
          />
          Только мои
        </label>
      </div>
      <ErrorBanner error={events.error} />
      {events.isPending ? (
        <Loading />
      ) : events.data?.length ? (
        <AgendaView events={events.data} period={period} onOpen={setOpen} />
      ) : (
        !events.error && (
          <EmptyState
            title="Событий нет"
            description={
              mine
                ? 'В этот период вы не участвуете в событиях.'
                : 'В этот период событий нет.'
            }
          />
        )
      )}
      {open && (
        <EventModal
          event={open}
          onClose={() => {
            setOpen(undefined);
          }}
        />
      )}
    </>
  );
}
