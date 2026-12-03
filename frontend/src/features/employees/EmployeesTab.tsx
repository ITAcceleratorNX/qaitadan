import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { EmployeeResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner, Loading } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { AnonymizeModal } from './AnonymizeModal';
import {
  EMPLOYEES_KEY,
  assigneesQuery,
  employeesApi,
  type EmployeeFilter,
} from './api';
import { EmployeeAccountModal } from './EmployeeAccountModal';
import { EmployeeModal } from './EmployeeModal';
import { EmployeeRow, type EmployeeAction } from './EmployeeRow';
import { PaymentTermsModal } from './PaymentTermsModal';

type Category = EmployeeResponse['category'];

type OpenModal =
  | { kind: 'card'; employee: EmployeeResponse | null }
  | { kind: 'payment' | 'account' | 'anonymize'; employee: EmployeeResponse };

/** Можно ли показать раздел «Оплата» этого сотрудника, решает область права. */
function useCanSeePayment() {
  const { user } = useAuth();
  const scopes = (user?.grants ?? [])
    .filter(({ permission }) => permission === 'compensation.read')
    .map(({ scope }) => scope);
  return (employee: EmployeeResponse) =>
    scopes.includes('ALL') ||
    (scopes.includes('SELF') && employee.id === user?.employeeId);
}

export default function EmployeesTab() {
  const { can, user } = useAuth();
  const { directionId, options } = useReferences();
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const canSeePayment = useCanSeePayment();
  const canWrite = can('employees.write');
  const canLinkAccount = can('compensation.write');
  const canErase = can('personal_data.erase');
  const showContacts = can('employees.contacts.read');
  const isTeamLead =
    user?.roles.some(({ role }) => role === 'TEAM_LEAD') ?? false;

  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [category, setCategory] = useState<Category | ''>('');
  const [onlyTeam, setOnlyTeam] = useState(false);
  const [modal, setModal] = useState<OpenModal | null>(null);

  const filter: EmployeeFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
    category: category || undefined,
    directionId,
    managerUserId: onlyTeam ? user?.id : undefined,
  };
  const { items, total, isPending, error, loadMore } = usePagedQuery(
    [...EMPLOYEES_KEY, 'list', filter],
    (page, signal) => employeesApi.list(filter, page, signal),
  );
  const { data: assignees = [] } = useQuery({
    ...assigneesQuery,
    enabled: canWrite || canLinkAccount,
  });
  const move = useMutation({
    mutationFn: (employee: EmployeeResponse) =>
      employeesApi.setActive(employee.id, !employee.isActive),
    onSettled: () => queryClient.invalidateQueries({ queryKey: EMPLOYEES_KEY }),
  });

  async function changeActive(employee: EmployeeResponse) {
    const confirmed =
      !employee.isActive ||
      (await confirm({
        title: 'Отправить сотрудника в архив?',
        message: `«${employee.fullName}» нельзя будет выбрать в новых записях. Учётная запись при этом не отключается.`,
        confirmLabel: 'В архив',
      }));
    if (confirmed) move.mutate(employee);
  }

  /** Только доступные действия; проверяет их всё равно backend. */
  function actionsFor(employee: EmployeeResponse): EmployeeAction[] {
    const canChange = canWrite && !employee.anonymizedAt;
    const open = (kind: OpenModal['kind']) => () => {
      setModal({ kind, employee });
    };
    return [
      canChange && { name: 'Изменить', run: open('card') },
      canSeePayment(employee) && { name: 'Оплата', run: open('payment') },
      canLinkAccount &&
        employee.category === 'STAFF' &&
        !employee.anonymizedAt && {
          name: 'Учётная запись',
          run: open('account'),
        },
      canChange && {
        name: employee.isActive ? 'В архив' : 'Восстановить',
        run: () => void changeActive(employee),
      },
      canErase &&
        !employee.isActive &&
        !employee.anonymizedAt && {
          name: 'Обезличить',
          run: open('anonymize'),
        },
    ].filter((action) => action !== false);
  }

  const closeModal = () => {
    setModal(null);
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
            onChange={(event) => {
              setQ(event.target.value);
            }}
          />
          <StatusSelect value={status} onChange={setStatus} />
          <Select
            aria-label="Категория"
            value={category}
            onChange={(value) => {
              setCategory(value as Category | '');
            }}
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
                onChange={(event) => {
                  setOnlyTeam(event.target.checked);
                }}
              />
              Моя команда
            </label>
          )}
        </div>
        {canWrite && (
          <button
            className="btn"
            type="button"
            onClick={() => {
              setModal({ kind: 'card', employee: null });
            }}
          >
            + Сотрудник
          </button>
        )}
      </div>

      <ErrorBanner error={error ?? move.error} />

      {isPending ? (
        <Loading />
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
                <th>
                  <span className="visually-hidden">Действия</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((employee) => (
                <EmployeeRow
                  key={employee.id}
                  employee={employee}
                  showContacts={showContacts}
                  actions={actionsFor(employee)}
                />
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
        />
      )}
      {modal?.kind === 'anonymize' && (
        <AnonymizeModal employee={modal.employee} onClose={closeModal} />
      )}
    </div>
  );
}
