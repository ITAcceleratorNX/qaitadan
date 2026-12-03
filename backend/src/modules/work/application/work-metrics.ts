import { Injectable } from '@nestjs/common';
import { Metrics } from '../../../platform/monitoring/metrics';

/** Бизнес-счётчики работ (§13.2). Растут после фиксации транзакции. */
@Injectable()
export class WorkMetrics {
  private readonly acceptances;

  constructor(metrics: Metrics) {
    this.acceptances = metrics.counter({
      name: 'task_acceptances_total',
      help: 'Принятые задачи; повторный запрос приёмки не считается',
    });
  }

  taskAccepted(): void {
    this.acceptances.inc();
  }
}
