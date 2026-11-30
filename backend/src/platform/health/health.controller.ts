import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { PrismaService } from '../database/prisma.service';
import { Public } from '../http/access-rule';
import { MigrationsIndicator, ShutdownIndicator } from './readiness.indicators';

const DB_PING_TIMEOUT_MS = 1500;

/**
 * Проверки для балансировщика и мониторинга (§13.4). Без авторизации: ответы не содержат
 * данных, только статусы зависимостей. Неготовность — HTTP 503.
 */
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly migrations: MigrationsIndicator,
    private readonly shutdown: ShutdownIndicator,
  ) {}

  @Get('live')
  @Public()
  @HealthCheck()
  @ApiOperation({
    summary: 'Liveness: процесс отвечает (перезапуск контейнера)',
  })
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @Public()
  @HealthCheck()
  @ApiOperation({
    summary:
      'Readiness: БД доступна, миграции применены, экземпляр не останавливается; иначе 503',
  })
  ready() {
    return this.health.check([
      () => this.shutdown.check('shutdown'),
      () =>
        this.prismaIndicator
          .pingCheck('database', this.prisma)
          .withTimeout(DB_PING_TIMEOUT_MS),
      () => this.migrations.check('migrations'),
    ]);
  }

  @Get()
  @Public()
  @ApiOperation({
    summary: 'Устаревшая проверка: то же, что /health/ready (503 без БД)',
    deprecated: true,
  })
  async legacy() {
    await this.ready();
    return {
      status: 'ok',
      service: 'qaitadan-crm-backend',
      database: 'up',
      timestamp: new Date().toISOString(),
    };
  }
}
