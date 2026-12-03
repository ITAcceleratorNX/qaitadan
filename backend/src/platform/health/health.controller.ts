import { applyDecorators, Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { PrismaService } from '../database/prisma.service';
import { Public } from '../http/access-rule';
import { ApiDataResponse } from '../http/api-data-response.decorator';
import { HealthStatusResponse } from './health.response';
import { MigrationsIndicator, ShutdownIndicator } from './readiness.indicators';

const DB_PING_TIMEOUT_MS = 1500;

/** Terminus описывает ответ без конверта { success, data }, поэтому описание своё. */
const Documented = () =>
  applyDecorators(
    ApiDataResponse(HealthStatusResponse),
    ApiResponse({ status: 503, description: 'Не готов: подробности в error' }),
  );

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
  @HealthCheck({ swaggerDocumentation: false })
  @Documented()
  @ApiOperation({
    summary: 'Liveness: процесс отвечает (перезапуск контейнера)',
  })
  live() {
    return this.health.check([]);
  }

  @Get('ready')
  @Public()
  @HealthCheck({ swaggerDocumentation: false })
  @Documented()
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
}
