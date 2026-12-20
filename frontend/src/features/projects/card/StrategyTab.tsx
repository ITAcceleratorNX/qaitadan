import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { formatDateTime } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { StatusBadge, type Tone } from '../../../shared/ui/Feedback';
import { isAccessDenied } from '../../../shared/api/errors';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useAuth } from '../../auth/AuthContext';
import { EVENTS_KEY, eventKey, eventsApi } from '../../calendar/api';
import { whenText } from '../../calendar/days';
import { EventDetails } from '../../calendar/EventDetails';
import { ScheduleModal } from '../../calendar/ScheduleModal';
import { useReferences } from '../../references/ReferencesContext';
import type { Project } from '../api';
import { isClosed } from '../statuses';
import { Section } from './Section';

type SessionStatus = 'REQUIRED' | 'SCHEDULED' | 'HELD';
const SESSION: Record<SessionStatus, { label: string; tone: Tone }> = {
  REQUIRED: { label: 'Нужно назначить', tone: 'warning' },
  SCHEDULED: { label: 'Назначена', tone: 'info' },
  HELD: { label: 'Проведена', tone: 'success' },
};

/**
 * Стратсессия проекта (ТЗ проектов §6, ADR-27 D8): пункт, текущее событие с действиями
 * и прошлые попытки. План по итогам в CRM не ведётся.
 */
export function StrategyTab({ project }: { project: Project }) {
  const { can } = useAuth();
  const { label } = useReferences();
  const [scheduling, setScheduling] = useState(false);
  const session = project.strategySession;
  const eventId = session?.eventId ?? null;
  const current = useQuery({
    queryKey: eventKey(eventId ?? ''),
    queryFn: ({ signal }) => eventsApi.get(eventId ?? '', signal),
    enabled: Boolean(eventId),
  });
  const history = useQuery({
    queryKey: [...EVENTS_KEY, 'project', project.id],
    queryFn: ({ signal }) => eventsApi.ofProject(project.id, signal),
  });
  if (!session) return null;
  const status = SESSION[session.status];
  const past = (history.data ?? []).filter(
    (event) => event.type === 'STRATEGY_SESSION' && event.id !== eventId,
  );
  const canSchedule =
    session.status === 'REQUIRED' &&
    !isClosed(project) &&
    can('strategy_session.write');
  return (
    <>
      <Section
        id="project-strategy"
        title="Стратсессия"
        action={
          canSchedule && (
            <Button
              size="sm"
              icon="plus"
              onClick={() => {
                setScheduling(true);
              }}
            >
              Назначить
            </Button>
          )
        }
      >
        <p>
          <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          {session.heldAt && (
            <span className="muted-line">
              {' '}
              {formatDateTime(session.heldAt)}
            </span>
          )}
        </p>
        {session.status === 'REQUIRED' && (
          <p className="hint">
            Без проведённой стратсессии проект не перейдёт в работу.
          </p>
        )}
        {/* Событие видно по своей области (участник, проект): вне её — только статус */}
        {eventId &&
          !isAccessDenied(current.error) &&
          (current.isPending ? (
            <Loading />
          ) : current.data ? (
            <EventDetails event={current.data} />
          ) : (
            <ErrorBanner error={current.error} />
          ))}
      </Section>
      {past.length > 0 && (
        <Section id="project-strategy-past" title="Прошлые попытки">
          <ul className="plain-list">
            {past.map((event) => (
              <li key={event.id}>
                <span>
                  {whenText(event)} · {label('eventStatus', event.status)}
                  {event.cancelReason && (
                    <div className="muted-line">{event.cancelReason}</div>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {scheduling && (
        <ScheduleModal
          projectId={project.id}
          onClose={() => {
            setScheduling(false);
          }}
        />
      )}
    </>
  );
}
