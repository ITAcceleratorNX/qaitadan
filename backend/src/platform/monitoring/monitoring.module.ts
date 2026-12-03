import { Global, Module } from '@nestjs/common';
import { DatabaseMetrics } from './database-metrics';
import { HttpMetrics } from './http-metrics';
import { Metrics } from './metrics';
import { MetricsServer } from './metrics-server';

/**
 * Наблюдаемость (§13): метрики Prometheus. Глобальный: бизнес-модули объявляют свои
 * счётчики через Metrics.
 */
@Global()
@Module({
  providers: [Metrics, HttpMetrics, DatabaseMetrics, MetricsServer],
  exports: [Metrics, HttpMetrics],
})
export class MonitoringModule {}
