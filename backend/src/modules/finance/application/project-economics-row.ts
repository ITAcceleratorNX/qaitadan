import type { PeriodEconomicsSource } from '../domain/accruals/period-economics';

/** Договорный период и всё, что нужно его плану и расчётному факту. */
export interface EconomicsPeriodRow {
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly directionId: string;
  readonly seqNo: number;
  /** Ответственный проекта: у договорного периода своего поля нет */
  readonly responsible: { readonly id: string; readonly name: string } | null;
  /** Направление с оплатой AdWave: ФОТ — из расчёта 2.2; null — общая экономика */
  readonly adwave: { readonly projectAmount: string | null } | null;
  readonly source: PeriodEconomicsSource;
}
