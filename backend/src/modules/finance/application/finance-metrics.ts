import { Injectable } from '@nestjs/common';
import { Metrics } from '../../../platform/monitoring/metrics';

/** Бизнес-счётчики финансов (§13.2). Растут после фиксации транзакции. */
@Injectable()
export class FinanceMetrics {
  private readonly calculations;
  private readonly exports;

  constructor(metrics: Metrics) {
    this.calculations = metrics.counter({
      name: 'accrual_month_calculations_total',
      help: 'Запуски расчёта окладов и проектных ставок месяца',
    });
    this.exports = metrics.counter({
      name: 'accrual_exports_total',
      help: 'Выгрузки реестра начислений в CSV',
    });
  }

  monthCalculated(): void {
    this.calculations.inc();
  }

  exported(): void {
    this.exports.inc();
  }
}
