import { Injectable } from '@nestjs/common';
import { Metrics } from '../../../platform/monitoring/metrics';

/** Бизнес-счётчики финансов (§13.2). Растут после фиксации транзакции. */
@Injectable()
export class FinanceMetrics {
  private readonly calculations;

  constructor(metrics: Metrics) {
    this.calculations = metrics.counter({
      name: 'accrual_month_calculations_total',
      help: 'Запуски расчёта окладов и проектных ставок месяца',
    });
  }

  monthCalculated(): void {
    this.calculations.inc();
  }
}
