import type { EmployeeResponse } from '../../shared/api/schema';
import { useAuth } from '../auth/AuthContext';

/** Есть ли у права на оплату область, в которую входит сотрудник: все или свой профиль. */
function usePaymentScope(
  permission: 'compensation.read' | 'compensation.write' | 'accrual.read',
) {
  const { user, scopesOf } = useAuth();
  const scopes = scopesOf(permission);
  return (employee: EmployeeResponse) =>
    scopes.includes('ALL') ||
    (scopes.includes('SELF') && employee.id === user?.employeeId);
}

/** Можно ли показать раздел «Оплата» этого сотрудника, решает область права. */
export const useCanSeePayment = () => usePaymentScope('compensation.read');

/** Начисления сотрудника: все или свои (ресурс «Начисления», ADR-29). */
export const useCanSeeAccruals = () => usePaymentScope('accrual.read');

/** Можно ли менять условия оплаты сотрудника. */
export const useCanEditPayment = () => usePaymentScope('compensation.write');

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
