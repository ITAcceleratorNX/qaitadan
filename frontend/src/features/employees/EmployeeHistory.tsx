import { useInfiniteQuery } from '@tanstack/react-query';
import { api, unwrap } from '../../shared/api/client';
import type { AuditEventResponse } from '../../shared/api/schema';
import { formatDateTime } from '../../shared/lib/format';
import { Button } from '../../shared/ui/Button';
import { EmptyState } from '../../shared/ui/Feedback';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { useReferences } from '../references/ReferencesContext';
import { EMPLOYEES_KEY } from './api';

/** Подписи полей профиля в журнале; значения не показываются — в них личные данные. */
const FIELDS: Record<string, string> = {
  fullName: 'ФИО',
  category: 'Тип',
  isProjectPerformer: 'Проектный исполнитель',
  isOrganization: 'Организация',
  position: 'Должность',
  email: 'Email',
  phone: 'Телефон',
  notes: 'Заметки',
  consentGivenOn: 'Дата согласия',
  consentBasis: 'Основание согласия',
  consentDocumentRef: 'Документ согласия',
  managerUserId: 'Ответственный менеджер',
  specializations: 'Специализации',
  directions: 'Направления',
  isActive: 'Статус',
  userId: 'Учётная запись',
  anonymizedAt: 'Обезличивание',
};

function changedFields({ changes }: AuditEventResponse): string[] {
  return Object.keys(changes ?? {}).map((field) => FIELDS[field] ?? field);
}

/**
 * История профиля из журнала (`GET /audit`, право audit.read): кто, когда и что
 * изменил. Новые события сверху, старые подгружаются по курсору.
 */
export function EmployeeHistory({ employeeId }: { employeeId: string }) {
  const { label } = useReferences();
  const query = useInfiniteQuery({
    queryKey: [...EMPLOYEES_KEY, employeeId, 'audit'],
    queryFn: ({ pageParam, signal }) =>
      unwrap(
        api.GET('/api/v1/audit', {
          params: {
            query: {
              entityType: 'Employee',
              entityId: employeeId,
              ...(pageParam ? { after: pageParam } : {}),
            },
          },
          signal,
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (page) => page.meta.nextAfter ?? undefined,
  });
  const events = query.data?.pages.flatMap(({ items }) => items) ?? [];

  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorBanner error={query.error} />;
  if (events.length === 0) return <EmptyState title="Событий пока нет" />;

  return (
    <>
      <ol className="history-list" aria-label="История профиля">
        {events.map((event) => {
          const fields = changedFields(event);
          return (
            <li key={event.id}>
              <div className="history-head">
                <strong>{label('auditAction', event.action)}</strong>
                <span className="muted-line">
                  {formatDateTime(event.occurredAt)} ·{' '}
                  {event.actor?.fullName ?? 'Система'}
                </span>
              </div>
              {fields.length > 0 && <p>Изменено: {fields.join(', ')}</p>}
              {event.reason && <p>Основание: {event.reason}</p>}
            </li>
          );
        })}
      </ol>
      {query.hasNextPage && (
        <Button
          variant="secondary"
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Показать более ранние
        </Button>
      )}
    </>
  );
}
