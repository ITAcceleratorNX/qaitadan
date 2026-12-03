import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { isHealthCheck } from '../health/health-path';
import { routeTemplate } from '../http/route-template';
import { Metrics } from './metrics';

/**
 * Границы корзин включают цели SLO (0,3 с — чтение, 0,8 с — запись) и порог алерта (1 с).
 */
const BUCKETS = [0.025, 0.05, 0.1, 0.3, 0.5, 0.8, 1, 2.5, 5, 10];

/** Клиент закрыл соединение раньше ответа: код, как у nginx. */
const CLIENT_CLOSED = '499';

/** Задержка и коды ответов API: http_request_duration_seconds{route,method,status}. */
@Injectable()
export class HttpMetrics {
  private readonly duration;

  constructor(metrics: Metrics) {
    this.duration = metrics.histogram({
      name: 'http_request_duration_seconds',
      help: 'Время ответа API по маршрутам',
      labelNames: ['route', 'method', 'status'],
      buckets: BUCKETS,
    });
  }

  /**
   * Проверки здоровья не считаются: их много, а на ready при каждой выкатке 503 —
   * они исказили бы и задержку, и долю ошибок.
   */
  readonly middleware = (
    req: Request,
    res: Response,
    next: NextFunction,
  ): void => {
    if (isHealthCheck(req.originalUrl)) {
      next();
      return;
    }
    const stop = this.duration.startTimer();
    res.once('close', () => {
      stop({
        // Адреса без маршрута (404) — одним рядом, иначе их число не ограничено
        route: routeTemplate(req) ?? 'unmatched',
        method: req.method,
        status: res.writableFinished ? String(res.statusCode) : CLIENT_CLOSED,
      });
    });
    next();
  };
}
