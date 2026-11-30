import type { ExecutionContext } from '@nestjs/common';

/**
 * Правило доступа к маршруту. Объявляется на каждом методе контроллера; метод без правила
 * закрыт для всех (deny-by-default, SEC-1). Проверяют правила глобальные guards в access/.
 *
 * Метка живёт в platform, потому что нужна и health-check-ам, а platform не зависит от access.
 */
export type AccessRule<TPermission extends string = string> =
  | { readonly kind: 'public' }
  | { readonly kind: 'authenticated' }
  | { readonly kind: 'permission'; readonly permission: TPermission };

const ACCESS_RULE = Symbol('access-rule');

/** Декоратор только для методов: правило на классе открыло бы и будущие маршруты. */
export function defineAccessRule(rule: AccessRule): MethodDecorator {
  return (_target, propertyKey, descriptor: PropertyDescriptor) => {
    const handler = descriptor.value as object;
    if (Reflect.hasMetadata(ACCESS_RULE, handler)) {
      throw new Error(
        `${String(propertyKey)}: a route must have exactly one access rule`,
      );
    }
    Reflect.defineMetadata(ACCESS_RULE, rule, handler);
  };
}

export function accessRuleOf(handler: object): AccessRule | undefined {
  return Reflect.getMetadata(ACCESS_RULE, handler) as AccessRule | undefined;
}

export function routeAccessRule(
  context: ExecutionContext,
): AccessRule | undefined {
  return accessRuleOf(context.getHandler());
}

/** Доступно без входа. Только для входа в систему и health-check-ов. */
export const Public = (): MethodDecorator =>
  defineAccessRule({ kind: 'public' });

/** Доступно любому вошедшему пользователю, даже без ролей. */
export const Authenticated = (): MethodDecorator =>
  defineAccessRule({ kind: 'authenticated' });
