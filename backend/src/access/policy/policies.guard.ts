import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DomainError } from '../../platform/errors/domain-error';
import { routeAccessRule } from '../../platform/http/access-rule';
import type { AccessContext } from './access-context';
import type { Permission } from './permissions';

/** Глобальный guard: нет правила доступа — нет доступа (SEC-1). Работает после JwtAuthGuard. */
@Injectable()
export class PoliciesGuard implements CanActivate {
  private readonly logger = new Logger(PoliciesGuard.name);

  canActivate(context: ExecutionContext): boolean {
    const rule = routeAccessRule(context);
    if (rule?.kind === 'public') return true;

    const { user } = context
      .switchToHttp()
      .getRequest<{ user?: AccessContext }>();
    if (!user) throw new DomainError('UNAUTHORIZED');

    if (!rule) {
      this.logger.error(
        `${context.getClass().name}.${context.getHandler().name} has no access rule`,
      );
      throw new DomainError('FORBIDDEN');
    }
    if (
      rule.kind === 'permission' &&
      !user.can(rule.permission as Permission)
    ) {
      throw new DomainError('FORBIDDEN');
    }
    return true;
  }
}
