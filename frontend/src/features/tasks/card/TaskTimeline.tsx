import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { TaskTimelineEntryResponse } from '../../../shared/api/schema';
import { formatDateTime, formatQuantity } from '../../../shared/lib/format';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { Form, FormActions, TextAreaField } from '../../../shared/ui/form';
import { useReferences } from '../../references/ReferencesContext';
import { Section } from '../../projects/card/Section';
import { taskPartKey, tasksApi } from '../api';
import { commentSchema, type CommentForm } from '../schema';

const FIELD_LABELS: Record<string, string> = {
  title: 'Название',
  description: 'Описание',
  dueAt: 'Срок',
  plannedVolume: 'Объём',
  assigneeEmployeeId: 'Исполнитель',
  assignmentId: 'Назначение в проекте',
  assignerUserId: 'Постановщик',
};

function changeValue(
  field: string,
  value: string | null,
  label?: string | null,
) {
  if (label) return label;
  if (value === null || value === '') return '—';
  if (field === 'dueAt') return formatDateTime(value);
  if (field === 'plannedVolume') return formatQuantity(value);
  // Идентификаторы без подписи не показываем
  if (field.endsWith('Id')) return 'изменено';
  return value;
}

function Entry({ entry }: { entry: TaskTimelineEntryResponse }) {
  const { label } = useReferences();
  const head = (
    <div className="muted-line">
      {entry.actorName ?? 'Система'} · {formatDateTime(entry.at)}
    </div>
  );
  if (entry.kind === 'COMMENT')
    return (
      <li className="timeline-entry is-comment">
        {head}
        <p className="pre-line">{entry.body}</p>
      </li>
    );
  if (entry.kind === 'CHANGE')
    return (
      <li className="timeline-entry">
        {head}
        <ul>
          {(entry.changes ?? []).map((change) => (
            <li key={change.field}>
              {FIELD_LABELS[change.field] ?? change.field}:{' '}
              {changeValue(change.field, change.from, change.fromLabel)} →{' '}
              {changeValue(change.field, change.to, change.toLabel)}
            </li>
          ))}
        </ul>
      </li>
    );
  return (
    <li className="timeline-entry">
      {head}
      <p>
        {entry.fromStatus === entry.toStatus ? (
          // Замена до начала работы: статус прежний, запись хранит причину
          'Исполнитель заменён'
        ) : (
          <>
            {entry.fromStatus
              ? `${label('taskStatus', entry.fromStatus)} → `
              : 'Поставлена: '}
            {label('taskStatus', entry.toStatus ?? '')}
          </>
        )}
      </p>
      {entry.comment && <p className="pre-line">{entry.comment}</p>}
    </li>
  );
}

/**
 * Лента задачи: статусы, правки полей и комментарии одним списком по времени. Записи
 * не меняются и не удаляются.
 */
export function TaskTimeline({ taskId }: { taskId: string }) {
  const query = useQuery({
    queryKey: taskPartKey(taskId, 'timeline'),
    queryFn: ({ signal }) => tasksApi.timeline(taskId, signal),
  });
  const form = useForm<CommentForm>({
    resolver: zodResolver(commentSchema),
    defaultValues: { body: '' },
  });
  const send = useMutation({
    mutationFn: ({ body }: CommentForm) =>
      tasksApi.comment(taskId, body.trim()),
    onSuccess: async () => {
      form.reset();
      await query.refetch();
    },
  });
  const entries = [...(query.data ?? [])].reverse();
  return (
    <Section id="task-timeline" title="Лента">
      <Form form={form} onSubmit={send.mutateAsync}>
        <TextAreaField
          control={form.control}
          name="body"
          label="Комментарий"
          maxLength={4000}
        />
        <FormActions
          onCancel={() => {
            form.reset();
          }}
          submitLabel="Отправить"
        />
      </Form>
      <ErrorBanner error={query.error} />
      {query.isPending ? (
        <Loading />
      ) : entries.length === 0 ? (
        <EmptyState title="Записей нет" />
      ) : (
        <ol className="timeline" aria-label="Лента задачи">
          {entries.map((entry) => (
            <Entry key={`${entry.kind}-${entry.id}`} entry={entry} />
          ))}
        </ol>
      )}
    </Section>
  );
}
