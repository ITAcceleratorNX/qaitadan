import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AccessContext } from './access-context';

/** Кто выполняет запрос и что ему можно. Только на маршрутах без @Public(). */
export const CurrentAccess = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AccessContext =>
    context.switchToHttp().getRequest<{ user: AccessContext }>().user,
);
