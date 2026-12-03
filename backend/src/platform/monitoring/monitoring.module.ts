import { Global, Module } from '@nestjs/common';
import { DatabaseMetrics } from './database-metrics';
import { ErrorReporter } from './error-reporter';
import { HttpMetrics } from './http-metrics';
import { Metrics } from './metrics';
import { MetricsServer } from './metrics-server';

/**
 * Наблюдаемость (§13): метрики Prometheus и отправка ошибок. Глобальный: бизнес-модули
 * объявляют свои счётчики через Metrics.
 */
@Global()
@Module({
  providers: [
    Metrics,
    HttpMetrics,
    DatabaseMetrics,
    MetricsServer,
    ErrorReporter,
  ],
  exports: [Metrics, HttpMetrics, ErrorReporter],
})
export class MonitoringModule {}
