import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import type { Request } from 'express';
import { AppConfig } from '../../platform/config/app-config';
import { DomainError } from '../../platform/errors/domain-error';

/**
 * Защита от CSRF для маршрутов, где браузер сам отправляет cookie (§12.2). Вторая линия
 * после SameSite=Strict: поддомены считаются тем же сайтом, а Origin различает и их.
 * Браузер всегда отправляет Origin в POST-запросах, поэтому без него запрос отклоняется.
 */
@Injectable()
export class TrustedOriginGuard implements CanActivate {
  constructor(private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const { origin } = context.switchToHttp().getRequest<Request>().headers;
    if (!origin || !this.config.trustedOrigins.includes(origin)) {
      throw new DomainError('UNTRUSTED_ORIGIN');
    }
    return true;
  }
}
