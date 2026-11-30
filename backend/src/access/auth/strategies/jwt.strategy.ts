import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AppConfig } from '../../../platform/config/app-config';
import { RequestContext } from '../../../platform/context/request-context';
import { PrismaService } from '../../../platform/database/prisma.service';
import type { AccessContext } from '../../policy/access-context';
import { PRINCIPAL_INCLUDE, toAccessContext } from '../principal';

/** В токене только id: роли и статус всегда читаются из БД и не могут устареть. */
export interface JwtPayload {
  readonly sub: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly context: RequestContext,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.env.JWT_SECRET,
    });
  }

  /** Результат попадает в request.user. */
  async validate(payload: JwtPayload): Promise<AccessContext> {
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: PRINCIPAL_INCLUDE,
    });

    if (!user?.isActive) {
      throw new UnauthorizedException('User is inactive or not found');
    }

    // Автор изменений для журнала audit_log
    this.context.setActor(user.id);

    return toAccessContext(user);
  }
}
