import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { Metrics } from './metrics';

interface ConnectionsRow {
  readonly open: number;
  readonly max: number;
}

/**
 * Соединения с базой: сколько открыто всеми клиентами и каков предел сервера. Считаются в
 * момент запроса метрик. Алерт срабатывает раньше, чем новым соединениям начнут отказывать.
 */
@Injectable()
export class DatabaseMetrics {
  private readonly open;
  private readonly max;
  private pending?: Promise<void>;

  constructor(
    private readonly prisma: PrismaService,
    metrics: Metrics,
  ) {
    // Обе метрики ждут один и тот же запрос: prom-client собирает их параллельно
    const collect = () => this.refresh();
    this.open = metrics.gauge({
      name: 'db_connections_open',
      help: 'Открытые клиентские соединения с базой (все приложения)',
      collect,
    });
    this.max = metrics.gauge({
      name: 'db_connections_max',
      help: 'Предел соединений сервера базы (max_connections)',
      collect,
    });
  }

  private refresh(): Promise<void> {
    this.pending ??= this.query().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async query(): Promise<void> {
    try {
      const [row] = await this.prisma.$queryRaw<ConnectionsRow[]>`
        SELECT count(*)::int AS open,
               current_setting('max_connections')::int AS max
        FROM pg_stat_activity
        WHERE backend_type = 'client backend'`;
      this.open.set(row?.open ?? Number.NaN);
      this.max.set(row?.max ?? Number.NaN);
    } catch {
      // База недоступна: об этом скажет проверка ready. Старое значение не выдаём за новое
      this.open.set(Number.NaN);
      this.max.set(Number.NaN);
    }
  }
}
