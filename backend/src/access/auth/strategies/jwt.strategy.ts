import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import { AppConfig } from '../../../platform/config/app-config';
import { RequestContext } from '../../../platform/context/request-context';
import { PrismaService } from '../../../platform/database/prisma.service';
import { DomainError } from '../../../platform/errors/domain-error';
import type { AccessContext } from '../../policy/access-context';
import { SessionService } from '../../sessions/session.service';
import {
  JWT_ALGORITHM,
  JWT_AUDIENCE,
  JWT_ISSUER,
  type JwtPayload,
} from '../jwt.constants';
import { PRINCIPAL_INCLUDE, toAccessContext } from '../principal';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly context: RequestContext,
    private readonly calendar: BusinessCalendar,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.env.JWT_SECRET,
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  }

  /**
   * Результат попадает в request.user. Сессия и пользователь проверяются на каждый запрос:
   * выход, сброс пароля, отключение и смена ролей действуют сразу, а не через 15 минут.
   */
  async validate(payload: JwtPayload): Promise<AccessContext> {
    const session = await this.prisma.authSession.findUnique({
      where: { id: payload.sid },
      include: { user: { include: PRINCIPAL_INCLUDE } },
    });
    if (
      !session ||
      session.userId !== payload.sub ||
      !this.sessions.isActive(session) ||
      !session.user.isActive
    ) {
      throw new DomainError('SESSION_EXPIRED');
    }

    // Автор изменений для журнала audit_log
    this.context.setActor(session.userId);

    return toAccessContext(session.user, session.id, this.calendar.today());
  }
}
