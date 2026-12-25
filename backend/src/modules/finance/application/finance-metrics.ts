import { Injectable } from '@nestjs/common';
import { Metrics } from '../../../platform/monitoring/metrics';
import type { StatementMove } from '../domain/payroll-statement';

/** Бизнес-счётчики финансов (§13.2). Растут после фиксации транзакции. */
@Injectable()
export class FinanceMetrics {
  private readonly calculations;
  private readonly exports;
  private readonly refreshes;
  private readonly productionRuns;
  private readonly productionStatements;

  constructor(metrics: Metrics) {
    this.calculations = metrics.counter({
      name: 'accrual_month_calculations_total',
      help: 'Запуски расчёта окладов и проектных ставок месяца',
    });
    this.exports = metrics.counter({
      name: 'accrual_exports_total',
      help: 'Выгрузки реестра начислений в CSV',
    });
    this.refreshes = metrics.counter({
      name: 'adwave_payroll_refreshes_total',
      help: 'Автоматические обновления открытых месяцев AdWave по результату',
      labelNames: ['result'],
    });
    this.productionRuns = metrics.counter({
      name: 'production_payroll_runs_total',
      help: 'Запуски расчёта зарплаты Production по способу и результату',
      labelNames: ['trigger', 'result'],
    });
    this.productionStatements = metrics.counter({
      name: 'production_payroll_statement_moves_total',
      help: 'Решения по ведомостям Production: отправка, возврат, утверждение, закрытие',
      labelNames: ['move'],
    });
  }

  payrollRefreshed(result: 'succeeded' | 'failed'): void {
    this.refreshes.inc({ result });
  }

  productionPayroll(
    trigger: 'MANUAL' | 'AUTO',
    result: 'succeeded' | 'failed',
  ): void {
    this.productionRuns.inc({ trigger, result });
  }

  productionStatement(move: StatementMove): void {
    this.productionStatements.inc({ move });
  }

  monthCalculated(): void {
    this.calculations.inc();
  }

  exported(): void {
    this.exports.inc();
  }
}
