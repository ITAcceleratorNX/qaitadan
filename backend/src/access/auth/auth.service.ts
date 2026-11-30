import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../platform/database/prisma.service';
import { verifyPassword } from '../../platform/security/password';
import { normalizeEmail } from '../users/normalize-email';
import { LoginDto } from './dto/login.dto';
import { PRINCIPAL_INCLUDE, toSessionUser } from './principal';
import type { JwtPayload } from './strategies/jwt.strategy';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: normalizeEmail(dto.email) },
      include: PRINCIPAL_INCLUDE,
    });

    if (!user?.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload: JwtPayload = { sub: user.id };
    return {
      accessToken: await this.jwt.signAsync(payload),
      tokenType: 'Bearer',
      user: toSessionUser(user),
    };
  }

  /** Stateless JWT: client discards the token. Endpoint kept for API symmetry. */
  logout() {
    return { message: 'Logged out. Discard the access token on the client.' };
  }

  async me(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: PRINCIPAL_INCLUDE,
    });
    return toSessionUser(user);
  }
}
