import { useMutation, useQuery } from '@tanstack/react-query';
import type { TaskSubmissionResponse } from '../../../shared/api/schema';
import { formatDateTime, formatQuantity } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { saveDownload } from '../../documents/api';
import { Section } from '../../projects/card/Section';
import { taskPartKey, tasksApi, type Task } from '../api';

/** Секунды → «1:05». */
export const formatDuration = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

function Version({
  task,
  version,
  unit,
  accepted,
}: {
  task: Task;
  version: TaskSubmissionResponse;
  unit: string;
  accepted: boolean;
}) {
  const download = useMutation({
    mutationFn: async (fileId: string) => {
      saveDownload(await tasksApi.download(task.id, fileId));
    },
  });
  return (
    <article className="entity-card">
      <div className="entity-card-head">
        <h4 className="entity-card-title">
          Версия {version.seqNo}
          {accepted && ' — принята'}
        </h4>
        <span className="muted-line">
          {formatDateTime(version.submittedAt)}
        </span>
      </div>
      <div className="entity-card-body">
        {version.onBehalfReason && (
          <p className="hint">
            Сдал постановщик за исполнителя: {version.onBehalfReason}
          </p>
        )}
        {version.result && <p className="pre-line">{version.result}</p>}
        {version.quantity !== '0' && (
          <p>
            Сдано: {formatQuantity(version.quantity)} {unit}
          </p>
        )}
        {version.items.some((i) => i.durationSeconds !== null) && (
          <p>
            Длительность:{' '}
            {version.items
              .map((i) =>
                i.durationSeconds === null
                  ? '—'
                  : formatDuration(i.durationSeconds),
              )
              .join(', ')}
          </p>
        )}
        {version.links.length > 0 && (
          <ul>
            {version.links.map((link) => (
              <li key={link}>
                <a href={link} target="_blank" rel="noreferrer noopener">
                  {link}
                </a>
              </li>
            ))}
          </ul>
        )}
        <ErrorBanner error={download.error} />
        {version.files.map((file) => (
          <Button
            key={file.id}
            size="sm"
            variant="ghost"
            icon="documents"
            disabled={download.isPending}
            onClick={() => {
              download.mutate(file.id);
            }}
          >
            {file.fileName}
          </Button>
        ))}
      </div>
    </article>
  );
}

/** Сданные версии результата, новые сверху. Версия после сдачи не меняется (ADR-28 D3). */
export function TaskSubmissions({ task, unit }: { task: Task; unit: string }) {
  const query = useQuery({
    queryKey: taskPartKey(task.id, 'submissions'),
    queryFn: ({ signal }) => tasksApi.submissions(task.id, signal),
  });
  const versions = [...(query.data ?? [])].sort((a, b) => b.seqNo - a.seqNo);
  return (
    <Section id="task-submissions" title="Результат">
      <ErrorBanner error={query.error} />
      {query.isPending ? (
        <Loading />
      ) : versions.length === 0 ? (
        <EmptyState
          title="Работа ещё не сдана"
          description="Здесь появятся версии результата: описание, ссылки, файлы и количество."
        />
      ) : (
        <div className="stack">
          {versions.map((version) => (
            <Version
              key={version.id}
              task={task}
              version={version}
              unit={unit}
              accepted={task.acceptance?.submissionId === version.id}
            />
          ))}
        </div>
      )}
    </Section>
  );
}
