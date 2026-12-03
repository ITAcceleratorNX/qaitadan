import { Injectable } from '@nestjs/common';
import { Metrics } from '../../../platform/monitoring/metrics';

/**
 * Бизнес-счётчики продаж (§13.2): видно, что системой пользуются, и заметны аномалии.
 * Растут после фиксации транзакции, поэтому откаченное изменение не считается.
 */
@Injectable()
export class SalesMetrics {
  private readonly created;
  private readonly lost;

  constructor(metrics: Metrics) {
    this.created = metrics.counter({
      name: 'deals_created_total',
      help: 'Созданные сделки',
    });
    this.lost = metrics.counter({
      name: 'deals_lost_total',
      help: 'Проигранные сделки по кодам причин',
      labelNames: ['reason'],
    });
  }

  dealCreated(): void {
    this.created.inc();
  }

  /** Код причины из справочника: их немного, и они не меняются. */
  dealLost(reason: string): void {
    this.lost.inc({ reason });
  }
}
