import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';
import {
  listAssignees,
  listEmployees,
  setEmployeeActive,
  type Assignee,
  type Employee,
  type EmployeeCategory,
} from '../../api/employees';
import type { PageRequest } from '../../api/page';
import type { StatusFilter } from '../../api/references';
import { useAuth } from '../../auth/AuthContext';
import { LoadMore } from '../../components/LoadMore';
import { MemberBadge } from '../../components/MemberBadge';
import { Select } from '../../components/Select';
import { StatusSelect } from '../../components/StatusSelect';
import { usePagedList } from '../../hooks/usePagedList';
import { useReferences } from '../../references/ReferencesContext';
import { AnonymizeModal } from './AnonymizeModal';
import { EmployeeAccountModal } from './EmployeeAccountModal';
import { EmployeeModal } from './EmployeeModal';
import { PaymentTermsModal } from './PaymentTermsModal';

type OpenModal =
  | { kind: 'card'; employee: Employee | null }
  | { kind: 'payment' | 'account' | 'anonymize'; employee: Employee };

/** Можно ли показать раздел «Оплата» этого сотрудника, решает область права. */
function useCanSeePayment() {
  const { user } = useAuth();
  const scopes = (user?.grants ?? [])
    .filter(({ permission }) => permission === 'compensation.read')
    .map(({ scope }) => scope);
  return (employee: Employee) =>
    scopes.includes('ALL') ||
    (scopes.includes('SELF') && employee.id === user?.employeeId);
}

export function EmployeesTab() {
  const { can, user } = useAuth();
  const { directionId, label, options } = useReferences();
  const canSeePayment = useCanSeePayment();
  const canWrite = can('employees.write');
  const canLinkAccount = can('compensation.write');
  const canErase = can('personal_data.erase');
  const showContacts = can('employees.contacts.read');
  const isTeamLead =
    user?.roles.some(({ role }) => role === 'TEAM_LEAD') ?? false;

  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [category, setCategory] = useState('');
  const [onlyTeam, setOnlyTeam] = useState(false);
  const [modal, setModal] = useState<OpenModal | null>(null);

  const managerUserId = onlyTeam ? user?.id : undefined;
  const { items, total, loading, error, setError, reload, loadMore } =
    usePagedList(
      useCallback(
        (page: PageRequest) =>
          listEmployees({
            q,
            status,
            category: (category || undefined) as EmployeeCategory | undefined,
            directionId,
            managerUserId,
            ...page,
          }),
        [q, status, category, directionId, managerUserId],
      ),
    );

  useEffect(() => {
    if (!canWrite) return;
    void listAssignees()
      .then((data) => setAssignees(data.items))
      .catch(() => setAssignees([]));
  }, [canWrite]);

  async function changeActive(employee: Employee) {
    const question = `Отправить в архив сотрудника «${employee.fullName}»?`;
    if (employee.isActive && !confirm(question)) return;
    try {
      await setEmployeeActive(employee.id, !employee.isActive);
      await reload();
    } catch (err) {
      setError(errorMessage(err, 'Действие не выполнено'));
    }
  }

  /** Только доступные действия; проверяет их всё равно backend. */
  function actionsFor(employee: Employee) {
    const canChange = canWrite && !employee.anonymizedAt;
    return [
      canChange && {
        name: 'Изменить',
        run: () => setModal({ kind: 'card', employee }),
      },
      canSeePayment(employee) && {
        name: 'Оплата',
        run: () => setModal({ kind: 'payment', employee }),
      },
      canLinkAccount &&
        employee.category === 'STAFF' &&
        !employee.anonymizedAt && {
          name: 'Учётная запись',
          run: () => setModal({ kind: 'account', employee }),
        },
      canChange && {
        name: employee.isActive ? 'В архив' : 'Восстановить',
        run: () => void changeActive(employee),
      },
      canErase &&
        !employee.isActive &&
        !employee.anonymizedAt && {
          name: 'Обезличить',
          run: () => setModal({ kind: 'anonymize', employee }),
        },
    ].filter((action) => action !== false);
  }

  const closeModal = () => setModal(null);
  const onSaved = () => {
    closeModal();
    void reload();
  };

  return (
    <div>
      <div className="toolbar">
        <div className="toolbar-left">
          <input
            className="search"
            placeholder="Поиск по сотрудникам"
            aria-label="Поиск по сотрудникам"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <StatusSelect value={status} onChange={setStatus} />
          <Select
            aria-label="Категория"
            value={category}
            onChange={setCategory}
            options={[
              { value: '', label: 'Все категории' },
              ...options('employeeCategory'),
            ]}
          />
          {isTeamLead && (
            <label className="check-line">
              <input
                type="checkbox"
                checked={onlyTeam}
                onChange={(e) => setOnlyTeam(e.target.checked)}
              />
              Моя команда
            </label>
          )}
        </div>
        {canWrite && (
          <button
            className="btn"
            type="button"
            onClick={() => setModal({ kind: 'card', employee: null })}
          >
            + Сотрудник
          </button>
        )}
      </div>

      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}

      {loading ? (
        <div className="state">Загрузка…</div>
      ) : items.length === 0 ? (
        <div className="state">Сотрудники не найдены</div>
      ) : (
        <div className="list-panel">
          <table className="data-table">
            <thead>
              <tr>
                <th>Сотрудник</th>
                <th>Специализации</th>
                <th>Направления</th>
                {showContacts && <th>Контакты</th>}
                <th>Ответственный</th>
                <th>Статус</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((employee) => (
                <tr
                  key={employee.id}
                  className={employee.isActive ? '' : 'is-archived'}
                >
                  <td>
                    <MemberBadge fullName={employee.fullName} />
                    <div className="muted-line">
                      {[
                        employee.position,
                        employee.isOrganization
                          ? 'Организация'
                          : label('employeeCategory', employee.category),
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                    {employee.account && (
                      <div className="muted-line">
                        Учётная запись: {employee.account.fullName}
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="chip-list">
                      {employee.specializations.map(({ id, name }) => (
                        <span className="chip" key={id}>
                          {name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    {employee.directions.map(({ name }) => name).join(', ') ||
                      'Все'}
                  </td>
                  {showContacts && (
                    <td>
                      {employee.phone && <div>{employee.phone}</div>}
                      {employee.email && <div>{employee.email}</div>}
                      {!employee.phone && !employee.email && '—'}
                    </td>
                  )}
                  <td>
                    {employee.managerUser ? (
                      <MemberBadge fullName={employee.managerUser.fullName} />
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <span
                      className={`status-pill ${employee.isActive ? 'on' : 'off'}`}
                    >
                      {employee.isActive ? 'Активен' : 'Архив'}
                    </span>
                  </td>
                  <td className="actions-cell">
                    <div className="actions-stack">
                      {actionsFor(employee).map(({ name, run }) => (
                        <button
                          className="btn btn-ghost"
                          type="button"
                          key={name}
                          onClick={run}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

      {modal?.kind === 'card' && (
        <EmployeeModal
          employee={modal.employee}
          assignees={assignees}
          onClose={closeModal}
          onSaved={onSaved}
        />
      )}
      {modal?.kind === 'payment' && (
        <PaymentTermsModal employee={modal.employee} onClose={closeModal} />
      )}
      {modal?.kind === 'account' && (
        <EmployeeAccountModal
          employee={modal.employee}
          assignees={assignees}
          onClose={closeModal}
          onSaved={onSaved}
        />
      )}
      {modal?.kind === 'anonymize' && (
        <AnonymizeModal
          employee={modal.employee}
          onClose={closeModal}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
