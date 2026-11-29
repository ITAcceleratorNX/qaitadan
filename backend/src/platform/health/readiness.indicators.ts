import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { HealthIndicatorService } from '@nestjs/terminus';
import { PrismaService } from '../database/prisma.service';

/**
 * При SIGTERM экземпляр сразу перестаёт быть «готовым»: балансировщик убирает его из ротации,
 * пока текущие запросы завершаются (graceful shutdown, OPS-5).
 */
@Injectable()
export class ShutdownIndicator implements BeforeApplicationShutdown {
  private readonly logger = new Logger('Shutdown');
  private shuttingDown = false;

  constructor(private readonly indicator: HealthIndicatorService) {}

  beforeApplicationShutdown(signal?: string): void {
    this.shuttingDown = true;
    this.logger.log(
      `Received ${signal ?? 'shutdown'}: readiness is down, finishing in-flight requests`,
    );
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
