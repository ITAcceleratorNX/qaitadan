import type { EmployeeResponse } from '../../shared/api/schema';
import { useAuth } from '../auth/AuthContext';

/** Можно ли показать раздел «Оплата» этого сотрудника, решает область права. */
export function useCanSeePayment() {
  const { user, scopesOf } = useAuth();
  const scopes = scopesOf('compensation.read');
  return (employee: EmployeeResponse) =>
    scopes.includes('ALL') ||
    (scopes.includes('SELF') && employee.id === user?.employeeId);
}
