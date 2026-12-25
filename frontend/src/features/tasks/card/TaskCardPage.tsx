import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useRecordId } from '../../../shared/lib/recordId';
import { Button } from '../../../shared/ui/Button';
import { useConfirm } from '../../../shared/ui/ConfirmDialog';
import { StatusBadge } from '../../../shared/ui/Feedback';
import { ErrorBanner } from '../../../shared/ui/QueryState';
import { RecordHeader, RecordState } from '../../../shared/ui/RecordPage';
import { useToast } from '../../../shared/ui/Toast';
import { useAuth } from '../../auth/AuthContext';
import { useReferences } from '../../references/ReferencesContext';
import { taskKey, taskPartKey, tasksApi, type Task } from '../api';
import { AcceptModal } from '../modals/AcceptModal';
import { EditTaskModal } from '../modals/EditTaskModal';
import { ReassignModal } from '../modals/ReassignModal';
import { ReasonModal } from '../modals/ReasonModal';
import { SubmitModal } from '../modals/SubmitModal';
import { STATUS_TONE } from '../statuses';
import { taskActions } from '../taskActions';
import { useRefreshTasks } from '../useRefreshTasks';
import { TaskSubmissions } from './TaskSubmissions';
import { TaskShoot } from './TaskShoot';
import { TaskSummary } from './TaskSummary';
import { TaskTimeline } from './TaskTimeline';

const BACK = { backTo: '/tasks', backLabel: 'К задачам' };

type Dialog =
  | 'submit'
  | 'submitOnBehalf'
  | 'accept'
  | 'rework'
  | 'cancel'
  | 'edit'
  | 'reassign';

/**
 * Карточка задачи (ADR-28): контекст, план и факт, версии результата, лента. Кнопки — по
 * правам и статусу; каждое действие проверяет сервер, а после него перечитываются задача,
 * объёмы проекта и загрузка.
 */
export default function TaskCardPage() {
  const id = useRecordId();
  const { can, user } = useAuth();
  const { label, workUnits } = useReferences();
  const confirm = useConfirm();
  const toast = useToast();
  const navigate = useNavigate();
  const refresh = useRefreshTasks();
  const [dialog, setDialog] = useState<Dialog>();
  const [now] = useState(() => new Date());
  const query = useQuery({
    queryKey: taskKey(id),
    queryFn: ({ signal }) => tasksApi.get(id, signal),
  });
  const submissions = useQuery({
    queryKey: taskPartKey(id, 'submissions'),
    queryFn: ({ signal }) => tasksApi.submissions(id, signal),
    enabled: dialog === 'accept',
  });
  const act = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSuccess: () => refresh(),
    onError: () => refresh(),
  });
  const task = query.data;
  if (!task)
    return (
      <RecordState isPending={query.isPending} error={query.error} {...BACK} />
    );

  const unit = workUnits.find((u) => u.id === task.workUnitId)?.name ?? '';
  const actions = taskActions(task, can, {
    userId: user?.id,
    employeeId: user?.employeeId,
  });
  const close = () => {
    setDialog(undefined);
  };
  const open = (next: Dialog) => () => {
    setDialog(next);
  };
  const run = (message: string, request: (t: Task) => Promise<unknown>) =>
    act
      .mutateAsync(() => request(task))
      .then(() => {
        toast.success(message);
      });
  const latest = [...(submissions.data ?? [])].sort(
    (a, b) => b.seqNo - a.seqNo,
  )[0];

  const buttons: ReactNode[] = [];
  const add = (key: string, node: ReactNode, show: boolean) => {
    if (show) buttons.push(<span key={key}>{node}</span>);
  };
  add(
    'start',
    <Button
      disabled={act.isPending}
      onClick={() =>
        void run('Задача в работе', (t) => tasksApi.start(t.id, t.version))
      }
    >
      Начать
    </Button>,
    actions.start,
  );
  add(
    'submit',
    <Button onClick={open('submit')}>Сдать работу</Button>,
    actions.submit,
  );
  add(
    'submitOnBehalf',
    <Button variant="secondary" onClick={open('submitOnBehalf')}>
      Сдать за исполнителя
    </Button>,
    actions.submitOnBehalf,
  );
  add(
    'accept',
    <Button onClick={open('accept')}>Принять</Button>,
    actions.review,
  );
  add(
    'rework',
    <Button variant="secondary" onClick={open('rework')}>
      Вернуть на доработку
    </Button>,
    actions.review,
  );
  add(
    'takeOver',
    <Button
      variant="secondary"
      disabled={act.isPending}
      onClick={() => {
        void confirm({
          title: 'Стать постановщиком задачи?',
          message: `${task.assignerName} больше не ведёт этот проект. Проверять, править и отменять задачу будете вы.`,
          confirmLabel: 'Стать постановщиком',
        }).then(async (ok) => {
          if (!ok || !user) return;
          await run('Теперь вы постановщик', (t) =>
            tasksApi.takeOver(t.id, t.version, user.id),
          );
        });
      }}
    >
      Стать постановщиком
    </Button>,
    task.canTakeOver,
  );
  add(
    'edit',
    <Button variant="secondary" onClick={open('edit')}>
      Изменить
    </Button>,
    actions.edit,
  );
  add(
    'reassign',
    <Button variant="secondary" onClick={open('reassign')}>
      Заменить исполнителя
    </Button>,
    actions.reassign,
  );
  add(
    'cancel',
    <Button variant="danger" onClick={open('cancel')}>
      Отменить
    </Button>,
    actions.cancel,
  );
  add(
    'remove',
    <Button
      variant="danger"
      disabled={act.isPending}
      onClick={() => {
        void confirm({
          title: 'Удалить задачу?',
          message: 'Задача ещё не начата. Удаление останется в журнале.',
          confirmLabel: 'Удалить',
          danger: true,
        }).then(async (ok) => {
          if (!ok) return;
          await run('Задача удалена', (t) => tasksApi.remove(t.id, t.version));
          void navigate('/tasks');
        });
      }}
    >
      Удалить
    </Button>,
    actions.remove,
  );

  return (
    <>
      <RecordHeader
        {...BACK}
        title={task.title}
        badges={
          <StatusBadge tone={STATUS_TONE[task.status]}>
            {label('taskStatus', task.status)}
          </StatusBadge>
        }
        actions={buttons.length > 0 ? buttons : undefined}
      />
      <ErrorBanner error={act.error} />
      {task.type === 'STRATEGY_SESSION' && task.projectId && (
        <p className="hint">
          Системная задача: её статус меняют назначение, перенос и проведение
          стратсессии.{' '}
          {task.context.linked && (
            <Link to={`/projects/list/${task.projectId}?tab=strategy`}>
              Открыть стратсессию проекта
            </Link>
          )}
        </p>
      )}
      <TaskSummary task={task} unit={unit} now={now} />
      <TaskShoot task={task} />
      <TaskSubmissions task={task} unit={unit} />
      <TaskTimeline taskId={task.id} />

      {dialog === 'submit' && <SubmitModal task={task} onClose={close} />}
      {dialog === 'submitOnBehalf' && (
        <SubmitModal task={task} onBehalf onClose={close} />
      )}
      {dialog === 'edit' && <EditTaskModal task={task} onClose={close} />}
      {dialog === 'reassign' && task.projectId && (
        <ReassignModal
          task={{ ...task, projectId: task.projectId }}
          onClose={close}
        />
      )}
      {dialog === 'accept' && (
        <AcceptModal
          latest={latest}
          unit={unit}
          onClose={close}
          onAccept={(comment) =>
            run('Работа принята', (t) =>
              tasksApi.accept(t.id, t.version, comment),
            )
          }
        />
      )}
      {dialog === 'rework' && (
        <ReasonModal
          title="Вернуть на доработку"
          label="Что исправить"
          submitLabel="Вернуть"
          onClose={close}
          onSubmit={(text) =>
            run('Задача возвращена', (t) =>
              tasksApi.rework(t.id, t.version, text),
            )
          }
        />
      )}
      {dialog === 'cancel' && (
        <ReasonModal
          title="Отменить задачу"
          label="Причина"
          hint="Резерв объёма освободится. Отменённую задачу нельзя вернуть."
          submitLabel="Отменить задачу"
          danger
          onClose={close}
          onSubmit={(text) =>
            run('Задача отменена', (t) =>
              tasksApi.cancel(t.id, t.version, text),
            )
          }
        />
      )}
    </>
  );
}
