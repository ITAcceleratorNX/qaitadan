import type { BusinessDate } from '../../../../platform/time/business-date';
import type { CostLine } from '../../domain/adwave-economics';
import type {
  CostArticle,
  CostExclusion,
  ProductionCostLine,
} from '../../domain/production-economics';

/** Одно основание расхода периода со ссылкой на источник; сумма — до округления (ТЗ 4.1 §6). */
export interface CostEntry {
  readonly key: string;
  readonly article: CostArticle;
  /** Вид в источнике: часть ставки, доля оклада, поправка, сдельная работа */
  readonly component: string;
  readonly employeeId: string;
  readonly month: BusinessDate;
  readonly amount: string;
  readonly confirmed: boolean;
  /** null — вошла в расходы */
  readonly exclusion: CostExclusion | null;
  /** Начисление реестра (Production); у AdWave — null */
  readonly accrualId: string | null;
  /** Расчёт 2.2 (AdWave); у Production — null */
  readonly runId: string | null;
}

export const adwaveCosts = (lines: readonly CostLine[]): CostEntry[] =>
  lines.map((l) => ({
    key: [
      l.kind,
      l.adjustmentId ?? l.assignmentId ?? l.employeeId,
      l.month,
      l.runId ?? '',
    ].join('/'),
    article: 'FOT',
    component: l.kind,
    employeeId: l.employeeId,
    month: l.month,
    amount: l.amount,
    confirmed: l.confirmed,
    exclusion: null,
    accrualId: null,
    runId: l.runId,
  }));

export const productionCosts = (
  lines: readonly ProductionCostLine[],
): CostEntry[] =>
  lines.map((l) => ({
    key: `${l.accrualId}/${l.component}/${l.month}`,
    article: l.article,
    component: l.component,
    employeeId: l.employeeId,
    month: l.month,
    amount: l.amount,
    confirmed: l.confirmed,
    exclusion: l.exclusion,
    accrualId: l.accrualId,
    runId: null,
  }));
