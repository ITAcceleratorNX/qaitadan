import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { EmployeeResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import {
  DataTable,
  RowActions,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import {
  FilterBar,
  FilterSelect,
  SearchField,
} from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useAuth } from '../auth/AuthContext';
import { useReferences } from '../references/ReferencesContext';
import { AnonymizeModal } from './AnonymizeModal';
import {
  EMPLOYEES_KEY,
  assigneesQuery,
  employeesApi,
  specializationsQuery,
  type EmployeeFilter,
} from './api';
import { EmployeeAccountModal } from './EmployeeAccountModal';
import { useEmployeeColumns } from './employeeColumns';
import { EmployeeModal } from './EmployeeModal';
import { useCanSeePayment } from './access';
import { useEmployeeActive } from './useEmployeeActive';

type Category = EmployeeResponse['category'];
type Level = NonNullable<EmployeeFilter['level']>;

type OpenModal =
  | { kind: 'card'; employee: EmployeeResponse | null }
  | { kind: 'account' | 'anonymize'; employee: EmployeeResponse };

export default function EmployeesTab() {
  const { can, scopesOf, user } = useAuth();
  const { directionId, options } = useReferences();
  const canSeePayment = useCanSeePayment();
  const canWrite = can('employees.write');
  const canLinkAccount = can('compensation.write');
  const canErase = can('personal_data.erase');
  const showContacts = can('employees.contacts.read');
  // У кого есть постоянная команда (область TEAM), тот может отобрать только её
  const hasTeam = scopesOf('team.read').includes('TEAM');

  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('active');
  const [category, setCategory] = useState<Category | ''>('');
  const [specializationId, setSpecializationId] = useState('');
  const [level, setLevel] = useState<Level | ''>('');
  const [onlyTeam, setOnlyTeam] = useState(false);
  const [modal, setModal] = useState<OpenModal | null>(null);
  const navigate = useNavigate();

  const filter: EmployeeFilter = {
    q: useDebouncedValue(q.trim()) || undefined,
    status,
    category: category || undefined,
    specializationId: specializationId || undefined,
    level: level || undefined,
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
  const columns = useEmployeeColumns(showContacts);
  const { data: specializations = [] } = useQuery(specializationsQuery);
  const { changeActive, error: moveError } = useEmployeeActive();

  /** Только доступные действия; проверяет их всё равно backend. */
  function actionsFor(employee: EmployeeResponse): RowAction[] {
    const canChange = canWrite && !employee.anonymizedAt;
    const open = (kind: OpenModal['kind']) => () => {
      setModal({ kind, employee });
    };
    return [
      canChange && { label: 'Изменить', onClick: open('card') },
      canSeePayment(employee) && {
        label: 'Оплата',
        onClick: () => {
          void navigate(`/team/employees/${employee.id}?tab=payment`);
        },
      },
      canLinkAccount &&
        employee.category === 'STAFF' &&
        !employee.anonymizedAt && {
          label: 'Учётная запись',
          onClick: open('account'),
        },
      canChange &&
        !(
          employee.isActive &&
          (employee.id === user?.employeeId ||
            (employee.account?.id === user?.id && !!user))
        ) && {
          label: employee.isActive ? 'В архив' : 'Восстановить',
          onClick: () => void changeActive(employee),
        },
      canErase &&
        !employee.isActive &&
        !employee.anonymizedAt && {
          label: 'Обезличить',
          onClick: open('anonymize'),
          danger: true,
        },
    ].filter((action) => action !== false);
  }

  const filtered =
    q !== '' ||
    status !== 'active' ||
    category !== '' ||
    specializationId !== '' ||
    level !== '' ||
    onlyTeam;
  function resetFilters() {
    setQ('');
    setStatus('active');
    setCategory('');
    setSpecializationId('');
    setLevel('');
    setOnlyTeam(false);
  }

  const closeModal = () => {
    setModal(null);
  };

  return (
    <div>
      <FilterBar
        onReset={filtered ? resetFilters : undefined}
        actions={
          canWrite && (
            <Button
              icon="plus"
              onClick={() => {
                setModal({ kind: 'card', employee: null });
              }}
            >
              Добавить сотрудника
            </Button>
          )
        }
      >
        <SearchField label="Поиск по сотрудникам" value={q} onChange={setQ} />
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
        <FilterSelect
          label="Специализация"
          value={specializationId}
          onChange={setSpecializationId}
          any="Все специализации"
          options={specializations.map(({ id, name, isActive }) => ({
            value: id,
            label: isActive ? name : `${name} (архив)`,
          }))}
        />
        <FilterSelect
          label="Уровень"
          value={level}
          onChange={(value) => {
            setLevel(value as Level | '');
          }}
          any="Любой уровень"
          options={options('capacityLevel')}
        />
        {hasTeam && (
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
      </FilterBar>

      <ErrorBanner error={error ?? moveError} />

      <DataTable
        label="Сотрудники"
        columns={columns}
        rows={items}
        rowKey={({ id }) => id}
        rowClassName={({ isActive }) => (isActive ? undefined : 'is-archived')}
        actions={(employee) => <RowActions actions={actionsFor(employee)} />}
        loading={isPending}
        empty={
          <EmptyState
            title="Сотрудники не найдены"
            description={
              filtered ? 'Измените поиск или сбросьте фильтры.' : undefined
            }
          />
        }
      />
      <LoadMore shown={items.length} total={total} onClick={loadMore} />

      {modal?.kind === 'card' && (
        <EmployeeModal
          employee={modal.employee}
          assignees={assignees}
          onClose={closeModal}
        />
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
