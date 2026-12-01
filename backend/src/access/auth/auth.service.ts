import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AuditAction, SessionRevokeReason } from '@prisma/client';
import { AuditWriter } from '../../platform/audit/audit-writer';
import { RequestContext } from '../../platform/context/request-context';
import { DomainError } from '../../platform/errors/domain-error';
import type { ErrorCode } from '../../platform/errors/error-catalog';
import {
  generatePassword,
  hashPassword,
  verifyPassword,
} from '../../platform/security/password';
import { Clock } from '../../platform/time/clock';
import type { AccessContext } from '../policy/access-context';
import { SessionService } from '../sessions/session.service';
import { lockUser } from '../users/lock-user';
import { normalizeEmail } from '../users/normalize-email';
import { isTemporaryPasswordExpired } from '../users/temporary-password';
import type { LoginDto } from './dto/login.dto';
import { PRINCIPAL_INCLUDE, type Principal, toSessionUser } from './principal';
import { type SignedIn, SignInService } from './sign-in.service';
import { AttemptThrottle } from './throttle/attempt-throttle';
import { loginTargets } from './throttle/throttle-rules';

/** Вход, обновление сессии и выход (§12.2). */
@Injectable()
export class AuthService implements OnModuleInit {
  private readonly logger = new Logger(AuthService.name);
  /** Хеш случайного пароля: с ним сравниваем, если пользователя нет (SEC-5). */
  private dummyHash = '';

  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly signIn: SignInService,
    private readonly sessions: SessionService,
    private readonly throttle: AttemptThrottle,
    private readonly audit: AuditWriter,
    private readonly context: RequestContext,
    private readonly clock: Clock,
  ) {}

  async onModuleInit(): Promise<void> {
    this.dummyHash = await hashPassword(generatePassword());
  }

  async login(dto: LoginDto): Promise<SignedIn> {
    const email = normalizeEmail(dto.email);
    const attempt = loginTargets(email, this.context.client.ip);
    await this.throttle.consume(attempt);

    const verified = await this.verifyCredentials(email, dto.password);
    const signedIn = await this.signIn.open({
      verified,
      rejectedAs: 'INVALID_CREDENTIALS',
      beforeOpen: () => this.markLogin(verified.id),
    });
    await this.throttle.succeed(attempt);
    return signedIn;
  }

  async refresh(token: unknown): Promise<SignedIn> {
    const result = await this.sessions.rotate(token);
    switch (result.status) {
      case 'rotated':
        return this.signIn.respond(
          result.userId,
          result.session.id,
          result.session,
        );
      case 'recent':
        return this.signIn.respond(result.userId, result.sessionId, null);
      case 'reused':
        this.logger.warn(
          `Refresh token reuse: session ${result.sessionId} of user ${result.userId} is revoked`,
        );
        await this.record(AuditAction.SESSION_REUSE_DETECTED, result.userId);
        throw new DomainError('SESSION_EXPIRED');
      case 'invalid':
        throw new DomainError('SESSION_EXPIRED');
    }
  }

  async logout({ userId, sessionId }: AccessContext): Promise<void> {
    if (!sessionId) return;
    await this.txHost.withTransaction(async () => {
      await this.sessions.revoke(sessionId, SessionRevokeReason.LOGOUT);
      await this.record(AuditAction.LOGOUT, userId);
    });
  }

  /** Под блокировкой: вход, который выполняется одновременно, либо завершится, либо начнётся после. */
  async logoutAll({ userId }: AccessContext): Promise<void> {
    await this.txHost.withTransaction(async () => {
      await lockUser(this.txHost.tx, userId);
      await this.sessions.revokeAll(userId, SessionRevokeReason.LOGOUT_ALL);
      await this.record(AuditAction.LOGOUT, userId);
    });
  }

  async me({ userId, sessionId }: AccessContext) {
    return toSessionUser(await this.signIn.findActive(userId), sessionId);
  }

  /** Пароль сравнивается всегда: по времени ответа нельзя узнать, есть ли такой email. */
  private async verifyCredentials(
    email: string,
    password: string,
  ): Promise<Principal> {
    const user = await this.txHost.tx.user.findUnique({
      where: { email },
      include: PRINCIPAL_INCLUDE,
    });
    const hash = user?.passwordHash ?? this.dummyHash;
    const isValid = await verifyPassword(password, hash);

    if (!user?.isActive || !isValid) {
      return this.rejectLogin(user, 'INVALID_CREDENTIALS');
    }
    if (isTemporaryPasswordExpired(user, this.clock.now())) {
      return this.rejectLogin(user, 'TEMPORARY_PASSWORD_EXPIRED');
    }
    return user;
  }

  /** Неизвестный email не записывается: в это поле по ошибке вводят и пароль. */
  private async rejectLogin(
    user: Principal | null,
    code: ErrorCode,
  ): Promise<never> {
    this.logger.warn(
      user ? `Failed login of user ${user.id}` : 'Failed login: unknown email',
    );
    if (user) await this.record(AuditAction.LOGIN_FAILED, user.id);
    throw new DomainError(code);
  }

  private async markLogin(userId: string): Promise<void> {
    // Через SQL, чтобы вход не менял users.updated_at
    await this.txHost.tx.$executeRaw`
      UPDATE "users" SET "last_login_at" = ${this.clock.now()}
      WHERE "id" = ${userId}::uuid`;
    this.context.setActor(userId);
    await this.record(AuditAction.LOGIN, userId);
  }

  private record(action: AuditAction, userId: string): Promise<void> {
    return this.audit.record({ action, entityType: 'User', entityId: userId });
  }
}
