import { Link } from 'react-router-dom';
import type { EmployeeResponse } from '../../shared/api/schema';
import type { Column } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/Feedback';
import { MemberBadge } from '../../shared/ui/MemberBadge';
import { DirectionLabels } from '../references/DirectionLabel';
import { useReferences } from '../references/ReferencesContext';

/** Колонки таблицы сотрудников. Контакты — только тем, кому их можно видеть. */
export function useEmployeeColumns(
  showContacts: boolean,
): Column<EmployeeResponse>[] {
  const { label } = useReferences();

  return [
    {
      key: 'employee',
      header: 'Сотрудник',
      render: (employee) => (
        <>
          <Link to={`/team/employees/${employee.id}`}>
            <MemberBadge fullName={employee.fullName} />
          </Link>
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
        </>
      ),
    },
    {
      key: 'specializations',
      header: 'Специализации',
      render: ({ specializations }) => (
        <div className="chip-list">
          {specializations.map(({ id, name, level }) => (
            <span className="chip" key={id}>
              {level ? `${name} · ${label('capacityLevel', level)}` : name}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'directions',
      header: 'Направления',
      render: ({ directions }) => (
        <div className="chip-list">
          <DirectionLabels directions={directions} />
        </div>
      ),
    },
    ...(showContacts
      ? [
          {
            key: 'contacts',
            header: 'Контакты',
            render: ({ phone, email }: EmployeeResponse) => (
              <>
                {phone && <div>{phone}</div>}
                {email && <div>{email}</div>}
                {!phone && !email && '—'}
              </>
            ),
          },
        ]
      : []),
    {
      key: 'manager',
      header: 'Ответственный',
      render: ({ managerUser }) =>
        managerUser ? <MemberBadge fullName={managerUser.fullName} /> : '—',
    },
    {
      key: 'status',
      header: 'Статус',
      render: ({ isActive }) => (
        <StatusBadge tone={isActive ? 'success' : 'neutral'}>
          {isActive ? 'Активен' : 'Архив'}
        </StatusBadge>
      ),
    },
  ];
}
