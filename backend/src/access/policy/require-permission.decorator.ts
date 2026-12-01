import { defineAccessRule } from '../../platform/http/access-rule';
import type { Permission } from './permissions';

/**
 * Маршрут доступен, если у пользователя есть разрешение хотя бы в одной области.
 * Какие именно записи он видит, ограничивает use case: scopeWhere() или canForEmployee().
 */
export const RequirePermission = (permission: Permission): MethodDecorator =>
  defineAccessRule({ kind: 'permission', permission });
