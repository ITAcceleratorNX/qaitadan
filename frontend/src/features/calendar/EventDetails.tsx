import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { StatusBadge } from '../../shared/ui/Feedback';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { useToast } from '../../shared/ui/Toast';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { eventsApi, type CalendarEvent } from './api';
import { CancelModal } from './CancelModal';
import { whenText } from './days';
import { ScheduleModal } from './ScheduleModal';
import { useRefreshEvents } from './useRefreshEvents';

export const EVENT_TONE = {
  PLANNED: 'warning',
  CONFIRMED: 'info',
  COMPLETED: 'success',
  CANCELLED: 'neutral',
} as const;

const isOpen = (event: CalendarEvent) =>
  event.status === 'PLANNED' || event.status === 'CONFIRMED';

/**
 * Событие и действия по нему (ADR-27 D8): согласовать дату, отметить проведённой,
 * перенести, отменить, снять участника. Кто вправе согласовать, решает сервер: кнопка
 * видна всем с `strategy_session.write`, отказ показывается ошибкой.
 */
export function EventDetails({
  event,
  showProject = false,
}: {
  event: CalendarEvent;
  showProject?: boolean;
}) {
  const { can, user } = useAuth();
  const { label } = useReferences();
  const toast = useToast();
  const confirm = useConfirm();
  const refresh = useRefreshEvents();
  const [dialog, setDialog] = useState<'schedule' | 'cancel'>();
  const write =
    can('strategy_session.write') &&
    event.type === 'STRATEGY_SESSION' &&
    isOpen(event);
  const act = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSuccess: () => refresh(),
    onError: () => refresh(),
  });
  const run = (action: () => Promise<unknown>, done: string) => {
    act.mutate(action, {
      onSuccess: () => {
        toast.success(done);
      },
    });
  };
  const close = () => {
    setDialog(undefined);
  };
  return (
    <div className="event-details">
      <p>
        <StatusBadge tone={EVENT_TONE[event.status]}>
          {label('eventStatus', event.status)}
        </StatusBadge>{' '}
        <strong>{whenText(event)}</strong>
      </p>
      {showProject && event.projectId && (
        <p>
          Проект:{' '}
          {event.projectLinked ? (
            <Link to={`/projects/list/${event.projectId}?tab=strategy`}>
              {event.projectName ?? 'Открыть'}
            </Link>
          ) : (
            event.projectName
          )}
        </p>
      )}
      {event.taskId && (
        <p>
          Задача: <Link to={`/tasks/${event.taskId}`}>Открыть</Link>
        </p>
      )}
      {event.locationOrUrl && <p>Где: {event.locationOrUrl}</p>}
      {event.approvedAt && (
        <p className="muted-line">
          Дата согласована {formatDateTime(event.approvedAt)}
        </p>
      )}
      {event.cancelReason && (
        <p className="muted-line">Причина отмены: {event.cancelReason}</p>
      )}
      <h4>Участники</h4>
      <ul className="plain-list">
        {event.participants.map((person) => (
          <li key={person.id}>
            <span>{person.name ?? 'Контакт клиента'}</span>
            {write && event.participants.length > 1 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  void confirm({
                    title: 'Снять участника?',
                    message: `${person.name ?? 'Контакт клиента'}: событие пропадёт из его календаря.`,
                    confirmLabel: 'Снять',
                    danger: true,
                  }).then((ok) => {
                    if (ok)
                      run(
                        () =>
                          eventsApi.removeParticipant(
                            event.id,
                            person.id,
                            event.version,
                          ),
                        'Участник снят',
                      );
                  })
                }
              >
                Снять
              </Button>
            )}
          </li>
        ))}
      </ul>
      <ErrorBanner error={act.error} />
      {event.type === 'SHOOT' &&
        event.status === 'PLANNED' &&
        event.approverUserId === user?.id && (
          <div className="button-row">
            <Button
              size="sm"
              loading={act.isPending}
              onClick={() => {
                run(
                  () => eventsApi.approveShoot(event.id, event.version),
                  'Выезд согласован',
                );
              }}
            >
              Согласовать выезд
            </Button>
          </div>
        )}
      {write && (
        <div className="button-row">
          {event.status === 'PLANNED' && (
            <Button
              size="sm"
              loading={act.isPending}
              onClick={() => {
                run(
                  () => eventsApi.approve(event.id, event.version),
                  'Дата согласована',
                );
              }}
            >
              Согласовать дату
            </Button>
          )}
          {event.status === 'CONFIRMED' && (
            <Button
              size="sm"
              loading={act.isPending}
              onClick={() => {
                run(
                  () => eventsApi.complete(event.id, event.version),
                  'Стратсессия проведена',
                );
              }}
            >
              Отметить проведённой
            </Button>
          )}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setDialog('schedule');
            }}
          >
            Перенести
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-danger"
            onClick={() => {
              setDialog('cancel');
            }}
          >
            Отменить
          </Button>
        </div>
      )}
      {dialog === 'schedule' && <ScheduleModal event={event} onClose={close} />}
      {dialog === 'cancel' && <CancelModal event={event} onClose={close} />}
    </div>
  );
}
