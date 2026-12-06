import { z } from 'zod';
import type {
  RoleAssignmentDto,
  RoleSummaryResponse,
} from '../../shared/api/schema';
import type { RoleAssignment } from './api';

type Role = RoleSummaryResponse;

/** Для CEO и операционного директора: обычными учётными записями они не управляют. */
export const MANAGEMENT_ROLE_REQUIRED =
  'Выберите роль с доступом к деньгам, ставкам или личным данным: остальными учётными записями управляет администратор.';

/** Направления выбирают при выдаче только у роли с режимом ON_ASSIGNMENT. */
export const needsDirections = ({
  directionMode,
}: Pick<Role, 'directionMode'>) => directionMode === 'ON_ASSIGNMENT';

/** Названия ролей через запятую. */
export const roleNames = (roles: readonly { name: string }[]) =>
  roles.map(({ name }) => name).join(', ');

/** Есть роль уровня MANAGEMENT: такой учётной записью управляют CEO и опер. директор. */
export const hasManagementRole = (selected: RoleAssignment[], roles: Role[]) =>
  selected.some(({ roleId }) =>
    roles.some(({ id, level }) => id === roleId && level === 'MANAGEMENT'),
  );

/** Текст ошибки или null, если роли можно сохранить. Окончательно их проверяет backend. */
export function validateRoles(
  selected: RoleAssignment[],
  roles: Role[],
): string | null {
  if (selected.length === 0) return 'Выберите хотя бы одну роль';

  const incomplete = roles.find(
    (role) =>
      needsDirections(role) &&
      selected.some(
        ({ roleId, directionIds }) =>
          roleId === role.id && !directionIds?.length,
      ),
  );
  return incomplete
    ? `Укажите хотя бы одно направление для роли «${incomplete.name}»`
    : null;
}

/**
 * Тело запроса. В форме у роли с режимом FIXED остаются её направления из ответа
 * backend, а отправлять их нельзя: где роль действует, задано в ней самой.
 */
export function toRoleAssignments(
  selected: RoleAssignment[],
  roles: Role[],
): RoleAssignmentDto[] {
  return selected.map(({ roleId, directionIds }) => {
    const role = roles.find(({ id }) => id === roleId);
    return {
      roleId,
      directionIds: !role || needsDirections(role) ? directionIds : null,
    };
  });
}

/**
 * Поле ролей формы. allowed — может ли текущий пользователь сохранить такой набор:
 * CEO и опер. директор управляют только учётными записями с ролью уровня MANAGEMENT.
 */
export const rolesField = (
  roles: Role[],
  allowed: (selected: RoleAssignment[]) => boolean,
) =>
  z.array(z.custom<RoleAssignment>()).superRefine((selected, context) => {
    const problem =
      validateRoles(selected, roles) ??
      (allowed(selected) ? null : MANAGEMENT_ROLE_REQUIRED);
    if (problem) context.addIssue({ code: 'custom', message: problem });
  });
