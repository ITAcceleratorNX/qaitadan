import type { RoleAssignment, RoleInfo } from '../../api/users';

/** Для CEO и операционного директора: обычными учётными записями они не управляют. */
export const MANAGEMENT_ROLE_REQUIRED =
  'Выберите роль РОП, финансиста или бухгалтера: остальными учётными записями управляет администратор.';

/** Текст ошибки или null, если роли можно сохранить. Окончательно их проверяет backend. */
export function validateRoles(
  selected: RoleAssignment[],
  roles: RoleInfo[],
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
