import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useRecordId } from '../../shared/lib/recordId';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/Feedback';
import { ErrorBanner } from '../../shared/ui/QueryState';
import {
  RecordHeader,
  RecordState,
  RecordTabs,
  type RecordTab,
} from '../../shared/ui/RecordPage';
import { useAuth } from '../auth/AuthContext';
import { EmployeeWorkloadTab } from '../workload/EmployeeWorkloadTab';
import { EmployeeNorms } from '../capacity/EmployeeNorms';
import { EmployeeAccrualsTab } from '../accruals/EmployeeAccrualsTab';
import { PaymentTab } from '../compensation/PaymentTab';
import { useReferences } from '../references/ReferencesContext';
import { EMPLOYEES_KEY, assigneesQuery, employeesApi } from './api';
import { EmployeeAccountModal } from './EmployeeAccountModal';
import { EmployeeHistory } from './EmployeeHistory';
import { EmployeeModal } from './EmployeeModal';
import { EmployeeProfile } from './EmployeeProfile';
import { useCanSeeAccruals, useCanSeeNorms, useCanSeePayment } from './access';
import { useEmployeeActive } from './useEmployeeActive';

const BACK = { backTo: '/team/employees', backLabel: 'К списку сотрудников' };

type Dialog = 'edit' | 'account';

/**
 * Карточка профиля сотрудника по адресу /team/employees/:id (ТЗ №3 §5.1).
 * «Нормативы» — по workload.read, «Оплата» — отдельная вкладка по праву
 * compensation.read, «Начисления» — по accrual.read (все или свои), «История» — по
 * audit.read.
 */
export default function EmployeeCardPage() {
  const id = useRecordId();
  const { can } = useAuth();
  const { label } = useReferences();
  const canSeePayment = useCanSeePayment();
  const canSeeNorms = useCanSeeNorms();
  const canSeeAccruals = useCanSeeAccruals();
  const { changeActive, error: moveError } = useEmployeeActive();
  // Вкладка в адресе: ссылка «Оплата» из списка и обновление страницы ведут на неё
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<Dialog>();
  const {
    data: employee,
    isPending,
    error,
  } = useQuery({
    queryKey: [...EMPLOYEES_KEY, 'card', id],
    queryFn: ({ signal }) => employeesApi.get(id, signal),
  });
  const canWrite = can('employees.write');
  const canLinkAccount = can('compensation.write');
  const { data: assignees = [] } = useQuery({
    ...assigneesQuery,
    enabled: canWrite || canLinkAccount,
  });

  if (!employee)
    return <RecordState isPending={isPending} error={error} {...BACK} />;

  const canChange = canWrite && !employee.anonymizedAt;
  const close = () => {
    setDialog(undefined);
  };
  const tabs: RecordTab[] = [
    {
      id: 'profile',
      label: 'Профиль',
      content: (
        <EmployeeProfile
          employee={employee}
          onLinkAccount={
            canLinkAccount &&
            employee.category === 'STAFF' &&
            !employee.anonymizedAt
              ? () => {
                  setDialog('account');
                }
              : undefined
          }
        />
      ),
    },
    ...(canSeeNorms(employee)
      ? [
          {
            id: 'norms',
            label: 'Нормативы',
            content: <EmployeeNorms employee={employee} />,
          },
        ]
      : []),
    ...(canSeeNorms(employee)
      ? [
          {
            id: 'workload',
            label: 'Загрузка',
            content: <EmployeeWorkloadTab employeeId={employee.id} />,
          },
        ]
      : []),
    ...(canSeePayment(employee)
      ? [
          {
            id: 'payment',
            label: 'Оплата',
            content: <PaymentTab employee={employee} />,
          },
        ]
      : []),
    ...(canSeeAccruals(employee)
      ? [
          {
            id: 'accruals',
            label: 'Начисления',
            content: <EmployeeAccrualsTab employeeId={employee.id} />,
          },
        ]
      : []),
    ...(can('audit.read')
      ? [
          {
            id: 'history',
            label: 'История',
            content: (
              <section className="card-section">
                <EmployeeHistory employeeId={employee.id} />
              </section>
            ),
          },
        ]
      : []),
  ];

  return (
    <>
      <RecordHeader
        {...BACK}
        title={employee.fullName}
        badges={
          <>
            <StatusBadge>
              {employee.isOrganization
                ? 'Организация'
                : label('employeeCategory', employee.category)}
            </StatusBadge>
            <StatusBadge tone={employee.isActive ? 'success' : 'neutral'}>
              {employee.isActive ? 'Активен' : 'Архив'}
            </StatusBadge>
            {employee.anonymizedAt && <StatusBadge>Обезличен</StatusBadge>}
          </>
        }
        actions={
          canChange && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setDialog('edit');
                }}
              >
                Изменить
              </Button>
              <Button
                variant="secondary"
                onClick={() => void changeActive(employee)}
              >
                {employee.isActive ? 'В архив' : 'Восстановить'}
              </Button>
            </>
          )
        }
      />
      <ErrorBanner error={moveError} />
      <RecordTabs
        label="Разделы карточки"
        tabs={tabs}
        active={
          tabs.some(({ id }) => id === params.get('tab'))
            ? (params.get('tab') ?? 'profile')
            : 'profile'
        }
        onChange={(next) => {
          setParams(next === 'profile' ? {} : { tab: next }, {
            replace: true,
          });
        }}
      />

      {dialog === 'edit' && (
        <EmployeeModal
          employee={employee}
          assignees={assignees}
          onClose={close}
        />
      )}
      {dialog === 'account' && (
        <EmployeeAccountModal
          employee={employee}
          assignees={assignees}
          onClose={close}
        />
      )}
    </>
  );
}
