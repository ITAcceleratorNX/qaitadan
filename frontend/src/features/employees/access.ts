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

/**
 * Можно ли показать нормативы сотрудника: все, своей команды (он у пользователя
 * ответственный менеджер) или свои. Направления проверяет backend.
 */
export function useCanSeeNorms() {
  const { user, scopesOf } = useAuth();
  const scopes = scopesOf('workload.read');
  return (employee: EmployeeResponse) =>
    scopes.includes('ALL') ||
    (scopes.includes('TEAM') &&
      employee.managerUser !== null &&
      employee.managerUser.id === user?.id) ||
    (scopes.includes('SELF') && employee.id === user?.employeeId);
}
