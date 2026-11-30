import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AppConfig } from '../../platform/config/app-config';
import { DomainError } from '../../platform/errors/domain-error';
import type { ErrorCode } from '../../platform/errors/error-catalog';
import {
  type IssuedSession,
  SessionService,
} from '../sessions/session.service';
import { lockUser } from '../users/lock-user';
import type { JwtPayload } from './jwt.constants';
import { PRINCIPAL_INCLUDE, type Principal, toSessionUser } from './principal';

export interface SignedIn {
  readonly body: {
    readonly accessToken: string;
    readonly expiresInSeconds: number;
    readonly user: ReturnType<typeof toSessionUser>;
  };
  /** Новый refresh-токен для cookie; null — у браузера уже есть действующий. */
  readonly session: IssuedSession | null;
}

interface OpenSessionOptions {
  /** Пользователь, чей пароль только что проверен. */
  readonly verified: Principal;
  /** Изменения в той же транзакции, до открытия сессии. */
  readonly beforeOpen: () => Promise<void>;
  /** Ошибка, если за время проверки пароля он изменился или пользователя отключили. */
  readonly rejectedAs: ErrorCode;
}

/** Общая часть входа, обновления сессии и смены пароля: открыть сессию и выдать токен. */
@Injectable()
export class SignInService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly jwt: JwtService,
    private readonly sessions: SessionService,
    private readonly config: AppConfig,
  ) {}

  /**
   * Проверка пароля занимает ~250 мс. Если за это время его сбросили или пользователя
   * отключили, вход со старым паролем не должен открыть новую сессию (SEC-15): под
   * блокировкой сверяем, что проверенный хеш всё ещё действует.
   */
  async open(options: OpenSessionOptions): Promise<SignedIn> {
    const { verified, beforeOpen, rejectedAs } = options;
    const session = await this.txHost.withTransaction(async () => {
      const { tx } = this.txHost;
      await lockUser(tx, verified.id);
      const current = await tx.user.findUnique({
        where: { id: verified.id },
        select: { isActive: true, passwordHash: true },
      });
      const unchanged = current?.passwordHash === verified.passwordHash;
      if (!current?.isActive || !unchanged) throw new DomainError(rejectedAs);

      await beforeOpen();
      return this.sessions.open(verified.id);
    });
    return this.respond(verified.id, session.id, session);
  }

  async respond(
    userId: string,
    sessionId: string,
    session: IssuedSession | null,
  ): Promise<SignedIn> {
    const user = await this.findActive(userId);
    const payload: JwtPayload = { sub: userId, sid: sessionId };
    return {
      body: {
        accessToken: await this.jwt.signAsync(payload),
        expiresInSeconds: this.config.env.ACCESS_TOKEN_TTL_SECONDS,
        user: toSessionUser(user, sessionId),
      },
      session,
    };
  }

  async findActive(id: string): Promise<Principal> {
    const user = await this.txHost.tx.user.findUnique({
      where: { id },
      include: PRINCIPAL_INCLUDE,
    });
    if (!user?.isActive) throw new DomainError('SESSION_EXPIRED');
    return user;
  }
}
