import { useInfiniteQuery } from '@tanstack/react-query';
import { formatDateTime } from '../../../shared/lib/format';
import { Button } from '../../../shared/ui/Button';
import { EmptyState } from '../../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../../shared/ui/QueryState';
import { PROJECTS_KEY, projectsApi } from '../api';
import { Section } from './Section';

const ENTITY: Record<string, string> = {
  Project: 'Карточка',
  ProjectPeriod: 'Период',
  ProjectAssignment: 'Команда',
};
const FIELDS: Record<string, string> = {
  name: 'Название',
  description: 'Описание',
  status: 'Статус',
  responsibleUserId: 'Ответственный',
  complexityLevelId: 'Сложность',
  complexityComment: 'Комментарий к сложности',
  teamConfirmedAt: 'Утверждение состава',
  handedOverAt: 'Передача тимлидам',
  startsOn: 'Начало',
  endsOn: 'Окончание',
  employeeId: 'Участник',
  projectRoleId: 'Роль',
  stage: 'Этап',
  validFrom: 'С',
  validTo: 'Не участвует с',
  endReason: 'Причина окончания',
  endComment: 'Комментарий',
  paymentTermId: 'Условия оплаты',
  paymentTermFrom: 'Условия действуют с',
};

/** Журнал проекта: кто, когда и что изменил. Новые события сверху. */
export function HistoryTab({ projectId }: { projectId: string }) {
  const query = useInfiniteQuery({
    queryKey: [...PROJECTS_KEY, projectId, 'history'],
    queryFn: ({ pageParam, signal }) =>
      projectsApi.history(projectId, pageParam || undefined, signal),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const events = query.data?.pages.flatMap(({ items }) => items) ?? [];
  let content;
  if (query.isPending) content = <Loading />;
  else if (query.error) content = <ErrorBanner error={query.error} />;
  else if (events.length === 0)
    content = <EmptyState title="Событий пока нет" />;
  else
    content = (
      <>
        <ol className="history-list" aria-label="Журнал проекта">
          {events.map((event) => (
            <li key={event.id}>
              <div className="history-head">
                <strong>{ENTITY[event.entityType] ?? event.entityType}</strong>
                <span className="muted-line">
                  {formatDateTime(event.occurredAt)} ·{' '}
                  {event.actorName ?? 'Система'}
                </span>
              </div>
              <ul>
                {event.changes.map((change) => (
                  <li key={change.field}>
                    {FIELDS[change.field] ?? change.field}:{' '}
                    {change.fromLabel ?? change.from ?? '—'} →{' '}
                    {change.toLabel ?? change.to ?? '—'}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        {query.hasNextPage && (
          <Button
            variant="secondary"
            loading={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            Показать ещё
          </Button>
        )}
      </>
    );
  return (
    <Section id="project-history" title="История">
      {content}
    </Section>
  );
}
