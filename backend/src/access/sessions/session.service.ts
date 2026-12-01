import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { SessionRevokeReason } from '@prisma/client';
import { AppConfig } from '../../platform/config/app-config';
import { RequestContext } from '../../platform/context/request-context';
import { Clock } from '../../platform/time/clock';
import {
  formatRefreshToken,
  generateRefreshSecret,
  hashRefreshSecret,
  parseRefreshToken,
} from './refresh-token';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Завершённые сессии хранятся для расследований (IP, устройство, причина отзыва). */
const KEEP_EXPIRED_DAYS = 90;

/**
 * Предыдущий токен недолго принимается: две вкладки могли обновить сессию одновременно.
 * По нему выдаётся только access-токен, поэтому вторая цепочка токенов не появляется.
 */
const PREVIOUS_TOKEN_GRACE_MS = 10_000;

export interface IssuedSession {
  readonly id: string;
  readonly refreshToken: string;
  readonly expiresAt: Date;
}

export type RotationResult =
  | {
      readonly status: 'rotated';
      readonly userId: string;
      readonly session: IssuedSession;
    }
  | {
      readonly status: 'recent';
      readonly userId: string;
      readonly sessionId: string;
    }
  | {
      readonly status: 'reused';
      readonly userId: string;
      readonly sessionId: string;
    }
  | { readonly status: 'invalid' };

/** Сессии пользователей (§12.2). Работает внутри текущей транзакции, если она открыта. */
@Injectable()
export class SessionService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly clock: Clock,
    private readonly config: AppConfig,
    private readonly context: RequestContext,
  ) {}

  async open(userId: string): Promise<IssuedSession> {
    const id = randomUUID();
    const secret = generateRefreshSecret();
    const createdAt = this.clock.now();
    const expiresAt = new Date(
      createdAt.getTime() + this.config.env.SESSION_TTL_DAYS * DAY_MS,
    );
    await this.deleteOldSessions(userId, createdAt);
    await this.txHost.tx.authSession.create({
      data: {
        id,
        userId,
        tokenHash: hashRefreshSecret(secret),
        createdAt,
        expiresAt,
        ...this.context.client,
      },
    });
    return { id, refreshToken: formatRefreshToken(id, secret), expiresAt };
  }

  /**
   * Меняет refresh-токен на новый. Условие и замена — один UPDATE: из параллельных запросов
   * с одним токеном проходит ровно один, и отозванная сессия не может ожить.
   * Срок сессии не продлевается.
   */
  async rotate(token: unknown): Promise<RotationResult> {
    const parsed = parseRefreshToken(token);
    if (!parsed) return { status: 'invalid' };

    const { sessionId, secretHash } = parsed;
    const now = this.clock.now();
    const secret = generateRefreshSecret();
    const [rotated] = await this.txHost.tx.$queryRaw<
      { userId: string; expiresAt: Date }[]
    >`
      UPDATE "auth_sessions"
      SET "previous_token_hash" = "token_hash",
          "token_hash" = ${hashRefreshSecret(secret)},
          "rotated_at" = ${now}
      WHERE "id" = ${sessionId}::uuid
        AND "token_hash" = ${secretHash}
        AND "revoked_at" IS NULL
        AND "expires_at" > ${now}
      RETURNING "user_id" AS "userId", "expires_at" AS "expiresAt"`;
    if (rotated) {
      const refreshToken = formatRefreshToken(sessionId, secret);
      return {
        status: 'rotated',
        userId: rotated.userId,
        session: { id: sessionId, refreshToken, expiresAt: rotated.expiresAt },
      };
    }
    return this.explainRejectedToken(sessionId, secretHash, now);
  }

  /** Сессия действует: её не отозвали и срок не истёк. Проверяется на каждый запрос. */
  isActive(session: { revokedAt: Date | null; expiresAt: Date }): boolean {
    return !session.revokedAt && session.expiresAt > this.clock.now();
  }

  async revoke(id: string, reason: SessionRevokeReason): Promise<void> {
    await this.revokeWhere({ id }, reason);
  }

  async revokeAll(userId: string, reason: SessionRevokeReason): Promise<void> {
    await this.revokeWhere({ userId }, reason);
  }

  /** Токен не подошёл: это повтор из соседней вкладки, кража или завершённая сессия. */
  private async explainRejectedToken(
    sessionId: string,
    secretHash: string,
    now: Date,
  ): Promise<RotationResult> {
    const session = await this.txHost.tx.authSession.findUnique({
      where: { id: sessionId },
    });
    if (!session || !this.isActive(session)) return { status: 'invalid' };

    const { userId, previousTokenHash, rotatedAt } = session;
    const isRecent =
      previousTokenHash === secretHash &&
      rotatedAt !== null &&
      now.getTime() - rotatedAt.getTime() <= PREVIOUS_TOKEN_GRACE_MS;
    if (isRecent) return { status: 'recent', userId, sessionId };

    await this.revoke(sessionId, SessionRevokeReason.TOKEN_REUSE);
    return { status: 'reused', userId, sessionId };
  }

  private async deleteOldSessions(userId: string, now: Date): Promise<void> {
    const keepAfter = new Date(now.getTime() - KEEP_EXPIRED_DAYS * DAY_MS);
    await this.txHost.tx.authSession.deleteMany({
      where: { userId, expiresAt: { lt: keepAfter } },
    });
  }

  /** Уже отозванные сессии сохраняют первую причину. */
  private async revokeWhere(
    where: { id: string } | { userId: string },
    reason: SessionRevokeReason,
  ): Promise<void> {
    await this.txHost.tx.authSession.updateMany({
      where: { ...where, revokedAt: null },
      data: { revokedAt: this.clock.now(), revokedReason: reason },
    });
  }
}
