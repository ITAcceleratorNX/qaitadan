import type { DatabaseClient } from '../../../platform/records';
import { sharedProjectEmployees } from './employee-project-contacts';
import {
  type AccessContext,
  type Permission,
  type ScopeCondition,
  scopeWhere,
} from '../../../access/policy';

interface EmployeeRef {
  readonly id: string;
  readonly managerUserId: string | null;
}

type EmployeeFilter = NonNullable<
  NonNullable<Parameters<DatabaseClient['employee']['findMany']>[0]>['where']
>;

/**
 * Чьи данные открывают области прав на сотрудников:
 *   SELF — карточка самого пользователя;
 *   TEAM — сотрудники, у которых он указан ответственным менеджером (§19.1 №28).
 * ASSIGNED (команда проекта) появится в PR-5, до этого ничего не открывает.
 *
 * Условие для БД и проверка загруженной записи описывают одно правило: меняйте их вместе.
 */
export function employeesInScope(
  access: AccessContext,
  permission: Permission,
): ScopeCondition<EmployeeFilter> {
  return scopeWhere<EmployeeFilter>(access, permission, {
    // Сотрудник может работать в нескольких направлениях, область — его команда
    direction: null,
    scopes: {
      ASSIGNED: () => sharedProjectEmployees(access),
      SELF: ({ employeeId }) => (employeeId ? { id: employeeId } : null),
      TEAM: ({ userId }) => ({ managerUserId: userId }),
    },
  });
}

export function isEmployeeInScope(
  access: AccessContext,
  permission: Permission,
  employee: EmployeeRef,
): boolean {
  return access.allows(permission, null, {
    SELF: employee.id === access.employeeId,
    TEAM: employee.managerUserId === access.userId,
  });
}
