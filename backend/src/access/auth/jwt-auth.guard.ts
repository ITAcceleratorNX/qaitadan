import { type ExecutionContext, Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { routeAccessRule } from '../../platform/http/access-rule';

/** Глобальный guard: токен обязателен везде, кроме маршрутов с @Public(). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  override canActivate(context: ExecutionContext) {
    return routeAccessRule(context)?.kind === 'public'
      ? true
      : super.canActivate(context);
  }
}
