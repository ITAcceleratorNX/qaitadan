import { useQuery } from '@tanstack/react-query';
import { useRecordId } from '../../shared/lib/recordId';
import { StatusBadge } from '../../shared/ui/Feedback';
import { RecordHeader, RecordState } from '../../shared/ui/RecordPage';
import { useReferences } from '../references/ReferencesContext';
import { EMPLOYEES_KEY, employeesApi } from './api';

const BACK = { backTo: '/team/employees', backLabel: 'К списку сотрудников' };

/**
 * Карточка профиля сотрудника по адресу /team/employees/:id (ТЗ №3 §5.1).
 * Блоки профиля, нормативы, оплата и история добавляются подзадачами 6–8 плана.
 */
export default function EmployeeCardPage() {
  const id = useRecordId();
  const { label } = useReferences();
  const {
    data: employee,
    isPending,
    error,
  } = useQuery({
    queryKey: [...EMPLOYEES_KEY, 'card', id],
    queryFn: ({ signal }) => employeesApi.get(id, signal),
  });

  if (!employee)
    return <RecordState isPending={isPending} error={error} {...BACK} />;

  return (
    <RecordHeader
      {...BACK}
      title={employee.fullName}
      badges={
        <>
          <StatusBadge>
            {label('employeeCategory', employee.category)}
          </StatusBadge>
          <StatusBadge tone={employee.isActive ? 'success' : 'neutral'}>
            {employee.isActive ? 'Активен' : 'Архив'}
          </StatusBadge>
        </>
      }
    />
  );
}
