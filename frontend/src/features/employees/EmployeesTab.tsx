import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { EmployeeResponse } from '../../shared/api/schema';
import { usePagedQuery } from '../../shared/api/usePagedQuery';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { Button } from '../../shared/ui/Button';
import { useConfirm } from '../../shared/ui/ConfirmDialog';
import {
  DataTable,
  RowActions,
  type RowAction,
} from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/Feedback';
import { FilterBar, SearchField } from '../../shared/ui/FilterBar';
import { LoadMore } from '../../shared/ui/LoadMore';
import { ErrorBanner } from '../../shared/ui/QueryState';
import { Select } from '../../shared/ui/Select';
import { StatusSelect, type StatusFilter } from '../../shared/ui/StatusSelect';
import { useToast } from '../../shared/ui/Toast';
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
import { useEmployeeColumns } from './employeeColumns';
import { EmployeeModal } from './EmployeeModal';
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
  const toast = useToast();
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
  const columns = useEmployeeColumns(showContacts);
  const move = useMutation({
    mutationFn: (employee: EmployeeResponse) =>
      employeesApi.setActive(employee.id, !employee.isActive),
    onSuccess: (_, employee) => {
      toast.success(
        employee.isActive
          ? `Перенесено в архив: «${employee.fullName}»`
          : `Восстановлено из архива: «${employee.fullName}»`,
      );
    },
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
  function actionsFor(employee: EmployeeResponse): RowAction[] {
    const canChange = canWrite && !employee.anonymizedAt;
    const open = (kind: OpenModal['kind']) => () => {
      setModal({ kind, employee });
    };
    return [
      canChange && { label: 'Изменить', onClick: open('card') },
      canSeePayment(employee) && { label: 'Оплата', onClick: open('payment') },
      canLinkAccount &&
        employee.category === 'STAFF' &&
        !employee.anonymizedAt && {
          label: 'Учётная запись',
          onClick: open('account'),
        },
      canChange && {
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
    q !== '' || status !== 'active' || category !== '' || onlyTeam;
  function resetFilters() {
    setQ('');
    setStatus('active');
    setCategory('');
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
      </FilterBar>

      <ErrorBanner error={error ?? move.error} />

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
