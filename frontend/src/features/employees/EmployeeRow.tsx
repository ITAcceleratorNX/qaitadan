import type { EmployeeResponse } from '../../shared/api/schema';
import { MemberBadge } from '../../shared/ui/MemberBadge';
import { useReferences } from '../references/ReferencesContext';

export type EmployeeAction = { name: string; run: () => void };

/** Строка таблицы сотрудников; набор действий решает список. */
export function EmployeeRow({
  employee,
  showContacts,
  actions,
}: {
  employee: EmployeeResponse;
  showContacts: boolean;
  actions: EmployeeAction[];
}) {
  const { label } = useReferences();
  const { phone, email } = employee;

  return (
    <tr className={employee.isActive ? '' : 'is-archived'}>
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
      <td>{employee.directions.map(({ name }) => name).join(', ') || 'Все'}</td>
      {showContacts && (
        <td>
          {phone && <div>{phone}</div>}
          {email && <div>{email}</div>}
          {!phone && !email && '—'}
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
        <span className={`status-pill ${employee.isActive ? 'on' : 'off'}`}>
          {employee.isActive ? 'Активен' : 'Архив'}
        </span>
      </td>
      <td className="actions-cell">
        <div className="actions-stack">
          {actions.map(({ name, run }) => (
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
  );
}
