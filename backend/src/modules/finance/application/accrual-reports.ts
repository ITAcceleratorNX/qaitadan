import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { enumLabel } from '../../directory';
import { accrualsCsv, type CsvAccrual } from '../domain/accruals/accrual-csv';
import type { AccrualFilter } from './finance-query';
import { FinanceMetrics } from './finance-metrics';

/** Больше строк выгрузка не отдаёт: файл собирается в памяти. */
export const EXPORT_LIMIT = 10_000;

export interface AccrualComparisonFilter extends Omit<
  AccrualFilter,
  'accrualMonth'
> {
  readonly month: string;
  readonly baseMonth: string;
}
export interface ComparisonAmounts {
  readonly count: number;
  readonly amountKzt: string;
  readonly baseCount: number;
  readonly baseAmountKzt: string;
  readonly deltaKzt: string;
}
export interface AccrualComparison {
  readonly month: string;
  readonly baseMonth: string;
  readonly rows: readonly (ComparisonAmounts & { readonly kind: string })[];
  readonly total: ComparisonAmounts;
}

/** Сравнение месяцев и строки выгрузки в области `accrual.read` (ТЗ финансов §3, P1). */
export abstract class AccrualReports {
  abstract comparison(
    access: AccessContext,
    filter: AccrualComparisonFilter,
  ): Promise<AccrualComparison>;
  /** Не больше `limit` строк; поля расчёта — только где разрешены основания. */
  abstract exportRows(
    access: AccessContext,
    filter: AccrualFilter,
    limit: number,
  ): Promise<CsvAccrual[]>;
}

@Injectable()
export class AccrualExportService {
  constructor(
    private readonly reports: AccrualReports,
    private readonly metrics: FinanceMetrics,
  ) {}

  @Transactional()
  private async rows(access: AccessContext, filter: AccrualFilter) {
    return this.reports.exportRows(access, filter, EXPORT_LIMIT + 1);
  }

  /** CSV для Excel: колонки расчёта — только у тех, кому видны основания. */
  async csv(access: AccessContext, filter: AccrualFilter): Promise<string> {
    const rows = await this.rows(access, filter);
    if (rows.length > EXPORT_LIMIT)
      throw new DomainError('ACCRUAL_EXPORT_TOO_LARGE');
    const csv = accrualsCsv(rows, {
      basis: access.can(P.ACCRUAL_BASIS_READ),
      label: enumLabel,
    });
    this.metrics.exported();
    return csv;
  }
}
