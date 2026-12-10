import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '../../../shared/ui/Button';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { Modal } from '../../../shared/ui/Modal';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import {
  CheckboxField,
  DateField,
  FieldRow,
  Form,
  FormActions,
  TextField,
} from '../../../shared/ui/form';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { EVENTS_KEY, eventsApi, type CalendarEvent } from '../../calendar/api';
import { EVENT_TONE } from '../../calendar/EventDetails';
import { whenText } from '../../calendar/days';
import {
  scheduleBody,
  scheduleDefaults,
  scheduleSchema,
  type ScheduleForm,
} from '../../calendar/schema';
import { Section } from '../../projects/card/Section';
import { useReferences } from '../../references/ReferencesContext';
import { taskPartKey, type Task } from '../api';
import { isOpen } from '../statuses';

const shootSchema = scheduleSchema.and(
  z.object({ assignerApproves: z.boolean() }),
);
type ShootForm = ScheduleForm & { assignerApproves: boolean };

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
          {shoot.status === 'PLANNED' && shoot.approverUserId === user?.id && (
            <div className="button-row">
              <Button
                size="sm"
                loading={approve.isPending}
                onClick={() => {
                  approve.mutate(shoot);
                }}
              >
                Согласовать выезд
              </Button>
            </div>
          )}
        </div>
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

function ShootModal({
  task,
  shoot,
  onClose,
  onSaved,
}: {
  task: Task;
  shoot: CalendarEvent | null;
  onClose: () => void;
  onSaved: () => Promise<unknown>;
}) {
  const toast = useToast();
  const form = useForm<ShootForm>({
    resolver: zodResolver(shootSchema),
    defaultValues: {
      ...scheduleDefaults(shoot ?? undefined),
      ...(shoot ? {} : { title: `Выезд: ${task.title}`.slice(0, 300) }),
      assignerApproves: shoot?.approverUserId === task.assignerUserId,
    },
  });
  const allDay = useWatch({ control: form.control, name: 'allDay' });
  const save = useMutation({
    mutationFn: (values: ShootForm) =>
      eventsApi.shoot(task.id, {
        ...scheduleBody(values),
        ...(shoot ? { version: shoot.version } : {}),
        ...(values.assignerApproves
          ? { approverUserId: task.assignerUserId }
          : {}),
      }),
    onSuccess: async () => {
      await onSaved();
      toast.success(shoot ? 'Выезд перенесён' : 'Выезд назначен');
      onClose();
    },
    onError: () => onSaved(),
  });
  return (
    <Modal
      title={shoot ? 'Перенести выезд' : 'Назначить выезд'}
      onClose={onClose}
    >
      <Form form={form} onSubmit={save.mutateAsync}>
        <TextField
          control={form.control}
          name="title"
          label="Название"
          required
          maxLength={300}
        />
        <CheckboxField control={form.control} name="allDay" label="Весь день" />
        {allDay ? (
          <FieldRow>
            <DateField
              control={form.control}
              name="startsOn"
              label="Первый день"
              required
            />
            <DateField
              control={form.control}
              name="endsOn"
              label="Последний день"
            />
          </FieldRow>
        ) : (
          <FieldRow>
            <TextField
              control={form.control}
              name="startsAt"
              label="Начало"
              type="datetime-local"
              required
            />
            <TextField
              control={form.control}
              name="endsAt"
              label="Окончание"
              type="datetime-local"
            />
          </FieldRow>
        )}
        <TextField
          control={form.control}
          name="locationOrUrl"
          label="Место или ссылка"
          maxLength={500}
        />
        <CheckboxField
          control={form.control}
          name="assignerApproves"
          label="Согласует постановщик задачи"
        />
        <p className="hint">
          Без отметки согласует SMM проекта. После переноса выезд нужно
          согласовать заново. Время — по Алматы.
        </p>
        <FormActions
          onCancel={onClose}
          submitLabel={shoot ? 'Перенести' : 'Назначить'}
        />
      </Form>
    </Modal>
  );
}
