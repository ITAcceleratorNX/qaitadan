import { once } from 'node:events';
import {
  type IncomingMessage,
  type Server,
  type ServerResponse,
  createServer,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { AppConfig } from '../config/app-config';
import { Metrics } from './metrics';

/**
 * GET /metrics на отдельном порту (METRICS_PORT). Reverse proxy отправляет в backend только
 * /api/*, а этот порт не публикуется: метрики видит только Prometheus во внутренней сети.
 * Запросы к нему не проходят через guards и не попадают в журнал и метрики API.
 */
@Injectable()
export class MetricsServer
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('Metrics');
  private server?: Server;

  constructor(
    private readonly metrics: Metrics,
    private readonly config: AppConfig,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const server = createServer((req, res) => void this.handle(req, res));
    server.listen(this.config.env.METRICS_PORT);
    await once(server, 'listening');
    this.server = server;
  }

  /** Порт, который выбрала система при METRICS_PORT=0 (в тестах). */
  get port(): number {
    return (this.server?.address() as AddressInfo | null)?.port ?? 0;
  }

  async onApplicationShutdown(): Promise<void> {
    const server = this.server;
    if (!server?.listening) return;
    server.close();
    await once(server, 'close');
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    if (req.method !== 'GET' || req.url?.split('?', 1)[0] !== '/metrics') {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await this.metrics.registry.metrics();
      res
        .writeHead(200, { 'Content-Type': this.metrics.registry.contentType })
        .end(body);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.stack : String(error));
      res.writeHead(500).end();
    }
  }
}
