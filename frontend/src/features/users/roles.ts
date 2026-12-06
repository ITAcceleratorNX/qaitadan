import { z } from 'zod';
import type { RoleInfoResponse } from '../../shared/api/schema';
import type { RoleAssignment } from './api';

/** Для CEO и операционного директора: обычными учётными записями они не управляют. */
export const MANAGEMENT_ROLE_REQUIRED =
  'Выберите роль с доступом к деньгам, ставкам или личным данным: остальными учётными записями управляет администратор.';

/** Текст ошибки или null, если роли можно сохранить. Окончательно их проверяет backend. */
export function validateRoles(
  selected: RoleAssignment[],
  roles: RoleInfoResponse[],
): string | null {
  if (selected.length === 0) return 'Выберите хотя бы одну роль';

  const incomplete = roles.find(
    ({ code, needsDirections }) =>
      needsDirections &&
      selected.some(
        ({ role, directionIds }) => role === code && !directionIds?.length,
      ),
  );
  return incomplete
    ? `Укажите хотя бы одно направление для роли «${incomplete.nameRu}»`
    : null;
}

/**
 * Поле ролей формы. allowed — может ли текущий пользователь сохранить такой набор:
 * CEO и опер. директор управляют только учётными записями с ролью уровня MANAGEMENT.
 */
export const rolesField = (
  roles: RoleInfoResponse[],
  allowed: (selected: RoleAssignment[]) => boolean,
) =>
  z.array(z.custom<RoleAssignment>()).superRefine((selected, context) => {
    const problem =
      validateRoles(selected, roles) ??
      (allowed(selected) ? null : MANAGEMENT_ROLE_REQUIRED);
    if (problem) context.addIssue({ code: 'custom', message: problem });
  });
