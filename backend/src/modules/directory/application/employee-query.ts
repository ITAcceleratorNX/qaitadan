import { type AccessContext, P } from '../../../access/policy';
import type { StatusListQueryDto } from '../../../platform/http/list-query.dto';
import type { PageRequest } from '../../../platform/http/page';
import { activeFilter, searchFilter } from '../../../platform/http/page';
import type { EnumCode } from '../domain/enum-labels';
import { employeesInScope } from './employee-access';

export interface EmployeeFilter extends PageRequest, StatusListQueryDto {
  readonly category?: EnumCode<'employeeCategory'>;
  readonly directionId?: string;
  readonly managerUserId?: string;
  readonly specializationId?: string;
  readonly level?: EnumCode<'capacityLevel'>;
}

export function employeesWhere(access: AccessContext, filter: EmployeeFilter) {
  const {
    q,
    status,
    category,
    directionId,
    managerUserId,
    specializationId,
    level,
  } = filter;
  const matches = searchFilter(q);
  return {
    isActive: activeFilter(status),
    category,
    managerUserId,
    specializations:
      specializationId || level
        ? { some: { specializationId, level } }
        : undefined,
    AND: [
      matches
        ? {
            OR: [
              { fullName: matches },
              { position: matches },
              {
                AND: [
                  { email: matches },
                  employeesInScope(access, P.EMPLOYEES_CONTACTS_READ),
                ],
              },
            ],
          }
        : {},
      directionId
        ? {
            OR: [
              { directions: { some: { directionId } } },
              { directions: { none: {} } },
            ],
          }
        : {},
    ],
  };
}
