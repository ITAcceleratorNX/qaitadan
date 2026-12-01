import { setTimeout } from 'node:timers/promises';
import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { AppConfig } from '../config/app-config';
import { PrismaService } from '../database/prisma.service';

/**
 * При SIGTERM экземпляр сразу перестаёт быть «готовым», но ещё отвечает, пока reverse proxy
 * не уберёт его из ротации (SHUTDOWN_DELAY_SECONDS). Только потом Nest закрывает соединения.
 * Без паузы прокси мог отправить запрос в закрывающееся соединение: GET он повторил бы, а
 * POST пропал бы, и у пользователя не сохранилась бы форма (OPS-5, infra/test).
 */
@Injectable()
export class ShutdownIndicator implements BeforeApplicationShutdown {
  private readonly logger = new Logger('Shutdown');
  private shuttingDown = false;

  constructor(
    private readonly indicator: HealthIndicatorService,
    private readonly config: AppConfig,
  ) {}

  async beforeApplicationShutdown(signal?: string): Promise<void> {
    this.shuttingDown = true;
    const delay = this.config.env.SHUTDOWN_DELAY_SECONDS;
    this.logger.log(
      `Received ${signal ?? 'shutdown'}: readiness is down, closing in ${delay} s`,
    );
    await setTimeout(delay * 1000);
  }

  check(key: string) {
    const session = this.indicator.check(key);
    return this.shuttingDown
      ? session.down('application is shutting down')
      : session.up();
  }
}

/** Все миграции применены: нет незавершённых и упавших записей в _prisma_migrations. */
@Injectable()
export class MigrationsIndicator {
  constructor(
    private readonly indicator: HealthIndicatorService,
    private readonly prisma: PrismaService,
  ) {}

  async check(key: string) {
    const session = this.indicator.check(key);
    try {
      const rows = await this.prisma.$queryRaw<{ pending: bigint }[]>`
        SELECT count(*) AS pending FROM "_prisma_migrations"
        WHERE finished_at IS NULL AND rolled_back_at IS NULL`;
      const pending = Number(rows[0]?.pending ?? 0);
      return pending === 0
        ? session.up()
        : session.down({ message: 'unfinished or failed migrations', pending });
    } catch {
      // Ошибка запроса (например, БД недоступна) — это «не готов» (503), а не 500
      return session.down('migrations state is unavailable');
    }
  }
}
