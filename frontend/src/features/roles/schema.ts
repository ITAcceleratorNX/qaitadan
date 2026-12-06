import { z } from 'zod';
import type { RoleDirectionMode, RoleResponse } from '../../shared/api/schema';
import { requiredText } from '../../shared/lib/schema';
import {
  grantsFromPermissions,
  toGrants,
  type Catalog,
  type Grant,
} from './grants';

/** Пределы — как у колонок roles.name, roles.description и основания в backend (role.dto.ts). */
export const roleSchema = z
  .object({
    name: requiredText(100),
    description: requiredText(500),
    directionMode: z.custom<RoleDirectionMode>(),
    directionIds: z.array(z.string()),
    grants: z.array(z.custom<Grant>()),
  })
  .refine(
    ({ directionMode, directionIds }) =>
      directionMode !== 'FIXED' || directionIds.length > 0,
    { path: ['directionIds'], error: 'Отметьте хотя бы одно направление' },
  );

export type RoleValues = z.infer<typeof roleSchema>;

export const reasonSchema = z.object({
  reason: requiredText(500).min(5, 'Не короче 5 символов'),
});

export type ReasonValues = z.infer<typeof reasonSchema>;

/** Роль в форме. У системной прав в каталоге нет: показываем то, что дают её разрешения. */
export function toValues(catalog: Catalog, role: RoleResponse): RoleValues {
  return {
    name: role.name,
    description: role.description,
    directionMode: role.directionMode,
    directionIds: role.directionIds,
    grants: role.isSystem
      ? grantsFromPermissions(catalog, role.permissions)
      : toGrants(role.grants),
  };
}

/** Тело запроса: направления передают только роли с режимом FIXED. */
export function toRoleBody(values: RoleValues) {
  return {
    name: values.name.trim(),
    description: values.description.trim(),
    directionMode: values.directionMode,
    directionIds: values.directionMode === 'FIXED' ? values.directionIds : null,
    grants: values.grants,
  };
}
