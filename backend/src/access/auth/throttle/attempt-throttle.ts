import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../platform/database/prisma.service';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import type { ThrottleTarget } from './throttle-rules';

const BASE_DELAY_SECONDS = 60;
const MAX_DELAY_SECONDS = 900;
/** После этого удвоения пауза всё равно больше максимума: степень ограничена от переполнения. */
const MAX_DOUBLINGS = 4;
const CLEANUP_BATCH = 1000;

/**
 * Ограничение попыток входа (SEC-4). Попытка списывается ДО проверки пароля одним атомарным
 * запросом: пачка одновременных запросов не может проверить больше паролей, чем разрешено.
 * Счётчики в PostgreSQL — общие для всех экземпляров приложения (§4.5).
 */
@Injectable()
export class AttemptThrottle {
  private readonly logger = new Logger(AttemptThrottle.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {}

  /** Списывает попытку по каждому правилу или бросает TOO_MANY_ATTEMPTS. */
  async consume(targets: readonly ThrottleTarget[]): Promise<void> {
    for (const target of targets) {
      const allowed = await this.consumeOne(target);
      if (!allowed) await this.reject(target);
    }
  }

  /** Успешная попытка не должна приближать блокировку. */
  async succeed(targets: readonly ThrottleTarget[]): Promise<void> {
    for (const { rule, key } of targets) {
      if (rule.onSuccess === 'reset') {
        await this.prisma.authThrottle.deleteMany({ where: { key } });
      } else {
        await this.prisma.$executeRaw`
          UPDATE "auth_throttles"
          SET "attempts" = GREATEST("attempts" - 1, 0),
              "blocked_until" = CASE
                WHEN "attempts" - 1 < ${rule.freeAttempts} THEN NULL
                ELSE "blocked_until"
              END
          WHERE "key" = ${key}`;
      }
    }
    await this.deleteExpired();
  }

  /**
   * Счётчики со случайными email может создавать кто угодно, поэтому истёкшие удаляются.
   * Порциями и мимо заблокированных строк: вход не ждёт другие запросы.
   */
  private async deleteExpired(): Promise<void> {
    await this.prisma.$executeRaw`
      DELETE FROM "auth_throttles" WHERE "key" IN (
        SELECT "key" FROM "auth_throttles"
        WHERE "expires_at" <= ${this.clock.now()}
        LIMIT ${CLEANUP_BATCH}
        FOR UPDATE SKIP LOCKED
      )`;
  }

  /** Во время паузы строка не меняется: заблокированные запросы её не продлевают. */
  private async consumeOne({ rule, key }: ThrottleTarget): Promise<boolean> {
    const now = this.clock.now();
    const expiresAt = new Date(now.getTime() + rule.forgetAfterSeconds * 1000);
    const updated = await this.prisma.$executeRaw`
      INSERT INTO "auth_throttles" AS t ("key", "attempts", "blocked_until", "expires_at")
      VALUES (${key}, 1, NULL, ${expiresAt})
      ON CONFLICT ("key") DO UPDATE
      SET "attempts" = CASE
            WHEN t."expires_at" <= ${now} THEN 1 ELSE t."attempts" + 1
          END,
          "blocked_until" = CASE
            WHEN t."expires_at" <= ${now} THEN NULL
            WHEN t."attempts" + 1 < ${rule.freeAttempts} THEN NULL
            ELSE ${now}::timestamptz + make_interval(secs => LEAST(
              ${BASE_DELAY_SECONDS} * power(
                2, LEAST(t."attempts" + 1 - ${rule.freeAttempts}, ${MAX_DOUBLINGS})
              ),
              ${MAX_DELAY_SECONDS}
            ))
          END,
          "expires_at" = ${expiresAt}
      WHERE t."blocked_until" IS NULL OR t."blocked_until" <= ${now}`;
    return updated > 0;
  }

  private async reject({ rule, key }: ThrottleTarget): Promise<never> {
    const row = await this.prisma.authThrottle.findUnique({ where: { key } });
    const waitMs =
      (row?.blockedUntil?.getTime() ?? 0) - this.clock.now().getTime();
    this.logger.warn(`Attempts are blocked by the rule ${rule.name}`);
    throw new DomainError('TOO_MANY_ATTEMPTS', {
      retryAfterSeconds: Math.max(1, Math.ceil(waitMs / 1000)),
    });
  }
}
