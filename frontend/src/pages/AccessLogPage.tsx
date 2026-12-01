import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { listAccessEvents, type AccessEvent } from '../api/accessLog';
import { errorMessage } from '../api/client';
import { listUsers, type CrmUser, type RoleAssignment } from '../api/users';
import { useAuth } from '../auth/AuthContext';
import { Select } from '../components/Select';
import { formatDateTime } from '../format';
import { useDescribeRole } from '../hooks/useDescribeRole';
import { useReferences } from '../references/ReferencesContext';

/** Этим значением backend заменяет данные обезличенного сотрудника. */
const ERASED = '[ERASED]';

type DescribeRole = (assignment: RoleAssignment) => string;

/** Изменения, которые понятны без технических подробностей; остальные поля не показываем. */
function describeChanges(
  { changes }: AccessEvent,
  describeRole: DescribeRole,
): string[] {
  const { roles, isActive, employeeId } = changes ?? {};
  const roleList = (value: unknown) =>
    ((value as RoleAssignment[] | null) ?? []).map(describeRole).join('; ') ||
    'нет';

  const lines: string[] = [];
  if (roles) {
    lines.push(`Роли: ${roleList(roles.from)} → ${roleList(roles.to)}`);
  }
  if (isActive) {
    lines.push(isActive.to ? 'Учётная запись включена' : 'Отключена');
  }
  if (employeeId?.to === ERASED) {
    lines.push('Изменена связь с карточкой, которую потом обезличили');
  } else if (employeeId) {
    lines.push(
      employeeId.to
        ? 'Связана с карточкой сотрудника'
        : 'Связь с карточкой сотрудника убрана',
    );
  }
  return lines;
}

/** Журнал доступов: вход, пароли, роли, отключение. Финансовых данных здесь нет. */
export function AccessLogPage() {
  const { can } = useAuth();
  const { label } = useReferences();
  const describeRole = useDescribeRole();
  const canRead = can('access_log.read');
  const [users, setUsers] = useState<CrmUser[]>([]);
  const [userId, setUserId] = useState('');
  const [events, setEvents] = useState<AccessEvent[]>([]);
  const [nextAfter, setNextAfter] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const currentFilter = useRef(userId);

  const load = useCallback(
    async (after?: string) => {
      setError('');
      try {
        const { items, meta } = await listAccessEvents({ userId, after });
        // Пока шёл запрос, могли выбрать другого пользователя
        if (currentFilter.current !== userId) return;
        setEvents((current) => (after ? [...current, ...items] : items));
        setNextAfter(meta.nextAfter);
      } catch (err) {
        setError(errorMessage(err, 'Ошибка загрузки'));
      } finally {
        setLoading(false);
      }
    },
    [userId],
  );

  useEffect(() => {
    currentFilter.current = userId;
    if (canRead) void load();
  }, [canRead, load, userId]);

  useEffect(() => {
    if (!canRead) return;
    void listUsers()
      .then(setUsers)
      .catch(() => setUsers([]));
  }, [canRead]);

  if (!canRead) return <Navigate to="/directories/services" replace />;

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <Select
            aria-label="Пользователь"
            value={userId}
            onChange={setUserId}
            options={[
              { value: '', label: 'Все пользователи' },
              ...users.map(({ id, fullName }) => ({
                value: id,
                label: fullName,
              })),
            ]}
          />
        </div>
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="state">Загрузка…</div>
      ) : events.length === 0 ? (
        <div className="state">Событий пока нет</div>
      ) : (
        <div className="list-panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Когда</th>
                <th>Учётная запись</th>
                <th>Событие</th>
                <th>Кто сделал</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td>{formatDateTime(event.occurredAt)}</td>
                  <td>{event.user.fullName ?? event.user.id}</td>
                  <td>
                    {label('auditAction', event.action)}
                    {describeChanges(event, describeRole).map((line) => (
                      <div className="muted-line" key={line}>
                        {line}
                      </div>
                    ))}
                    {event.reason && (
                      <div className="muted-line">
                        Основание: {event.reason}
                      </div>
                    )}
                  </td>
                  <td>
                    {event.actor
                      ? (event.actor.fullName ?? event.actor.id)
                      : 'Система'}
                  </td>
                  <td>{event.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {nextAfter && (
        <div className="load-more">
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => void load(nextAfter)}
          >
            Показать более старые
          </button>
        </div>
      )}
    </div>
  );
}
