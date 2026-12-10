import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { EVENTS_KEY, eventsApi, type CalendarEvent } from '../../calendar/api';
import { EVENT_TONE } from '../../calendar/EventDetails';
import { whenText } from '../../calendar/days';
import { Section } from '../../projects/card/Section';
import { useReferences } from '../../references/ReferencesContext';
import { taskPartKey, type Task } from '../api';
import { ReasonModal } from '../modals/ReasonModal';
import { isOpen } from '../statuses';
import { ShootModal } from './ShootModal';

/**
 * Выезд задачи (ADR-28 D7): событие календаря с согласующим. Назначают и переносят
 * постановщик или исполнитель; перенос сбрасывает согласование. Согласующий по
 * умолчанию — SMM проекта, если его нет — постановщик по отметке.
 */
export function TaskShoot({ task }: { task: Task }) {
  const { user } = useAuth();
  const { label } = useReferences();
  const toast = useToast();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const key = taskPartKey(task.id, 'shoot');
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => eventsApi.shootOf(task.id, signal),
    enabled: Boolean(task.projectId),
  });
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: EVENTS_KEY }),
    ]);
  const approve = useMutation({
    mutationFn: (shoot: CalendarEvent) =>
      eventsApi.approveShoot(shoot.id, shoot.version),
    onSuccess: async () => {
      await refresh();
      toast.success('Выезд согласован');
    },
    onError: () => refresh(),
  });
  if (!task.projectId) return null;
  const shoot = query.data ?? null;
  const planner =
    isOpen(task) &&
    (user?.id === task.assignerUserId ||
      (!!user?.employeeId && user.employeeId === task.assigneeEmployeeId));
  const shootOpen =
    !shoot || shoot.status === 'PLANNED' || shoot.status === 'CONFIRMED';
  const approver = shoot?.participants.find(
    (p) => p.userId && p.userId === shoot.approverUserId,
  );
  return (
    <Section
      id="task-shoot"
      title="Выезд"
      action={
        planner && shootOpen ? (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setEditing(true);
            }}
          >
            {shoot ? 'Перенести' : 'Назначить выезд'}
          </Button>
        ) : undefined
      }
    >
      <ErrorBanner error={query.error ?? approve.error} />
      {query.isPending ? (
        <Loading />
      ) : !shoot ? (
        <p className="muted-line">Выезд не назначен</p>
      ) : (
        <div className="stack">
          <p>
            <StatusBadge tone={EVENT_TONE[shoot.status]}>
              {label('eventStatus', shoot.status)}
            </StatusBadge>{' '}
            <strong>{whenText(shoot)}</strong>
          </p>
          {shoot.locationOrUrl && <p>Где: {shoot.locationOrUrl}</p>}
          <p className="muted-line">
            Согласует: {approver?.name ?? 'согласующий проекта'}
          </p>
          <div className="button-row">
            {shoot.status === 'PLANNED' &&
              shoot.approverUserId === user?.id && (
                <Button
                  size="sm"
                  loading={approve.isPending}
                  onClick={() => {
                    approve.mutate(shoot);
                  }}
                >
                  Согласовать выезд
                </Button>
              )}
            {planner && (
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  setCancelling(true);
                }}
              >
                Отменить выезд
              </Button>
            )}
          </div>
        </div>
      )}
      {cancelling && shoot && (
        <ReasonModal
          title="Отменить выезд"
          label="Причина"
          hint="Выезд останется в истории, можно будет назначить новый."
          submitLabel="Отменить выезд"
          danger
          onClose={() => {
            setCancelling(false);
          }}
          onSubmit={async (reason) => {
            try {
              await eventsApi.cancelShoot(task.id, shoot.version, reason);
              toast.success('Выезд отменён');
              setCancelling(false);
            } finally {
              await refresh();
            }
          }}
        />
      )}
      {editing && (
        <ShootModal
          task={task}
          shoot={shoot}
          onClose={() => {
            setEditing(false);
          }}
          onSaved={refresh}
        />
      )}
    </Section>
  );
}
