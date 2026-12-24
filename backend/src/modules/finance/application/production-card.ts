import { MoneyDecimal } from '../../../platform/money/money';
import {
  planDeviation,
  type EconomicsDeviation,
} from '../domain/accruals/plan-deviation';
import type { EconomicsFigures } from '../domain/adwave-economics';
import type {
  ProductionCostLine,
  ProductionReason,
  ProductionReportRow,
} from '../domain/production-economics';
import type { ProductionView } from './production-economics';
import type { EconomicsPeriodRow } from './project-economics-row';

type State = ProductionView['state'];

/** Экономика периода Production в карточке проекта (ТЗ 3.4 §6). */
export interface ProductionCard {
  /** Отпечаток всех исходных частей: одинаков в карточке, сводке и Excel */
  readonly version: string;
  readonly freshness: State['freshness'];
  readonly updatedAt: string | null;
  readonly complete: boolean;
  readonly fact: ProductionReportRow['fact'];
  readonly plan: ProductionReportRow['plan'];
  readonly deviation: ProductionReportRow['deviation'];
  readonly known: ProductionReportRow['known'];
  readonly bonuses: string | null;
  readonly lateAdjustments: ProductionView['late'];
  readonly byMonth: ProductionView['byMonth'];
  readonly months: State['months'];
  readonly profileSource: State['profileSource'];
  readonly parameterSetId: string | null;
  readonly profile: State['profile'];
  readonly problems: readonly (ProductionReason & {
    readonly employeeId?: string;
    readonly employeeName?: string | null;
    readonly assignmentId?: string;
  })[];
}

/** Причины вместе с теми, что не относятся к людям: чек, профиль, плановая выручка. */
const problemsOf = ({ costs, figures }: ProductionView) => [
  ...costs.problems,
  ...figures.reasons
    .filter((code) => !costs.problems.some((p) => p.code === code))
    .map((code) => ({ code })),
];

const total = (lines: readonly ProductionCostLine[]) =>
  lines.reduce((s, l) => s.plus(l.amount), new MoneyDecimal(0)).toFixed(2);

export function productionCard(
  row: EconomicsPeriodRow,
  view: ProductionView,
): {
  readonly checkKzt: string | null;
  readonly actual: EconomicsFigures;
  readonly deviation: EconomicsDeviation | null;
  readonly production: ProductionCard;
} {
  const { values, known } = view.figures;
  const lines = view.costs.lines.filter((l) => l.exclusion === null);
  const direct = lines.filter((l) => l.component !== 'SALARY');
  const actual: EconomicsFigures = {
    status: view.figures.complete ? 'CALCULATED' : 'NOT_CALCULATED',
    reasons: view.figures.reasons,
    fotApproved: total(direct.filter((l) => l.confirmed)),
    fotPreliminary: total(direct.filter((l) => !l.confirmed)),
    salaryShare: total(lines.filter((l) => l.component === 'SALARY')),
    fotTotal: values.team,
    fotKnown: new MoneyDecimal(known.fot).plus(known.contractors).toFixed(2),
    taxAmount: values.tax,
    adminShare: values.admin,
    costTotal: values.cost,
    margin: values.margin,
    marginPct: values.marginPct,
  };
  return {
    checkKzt: row.source.checkKzt,
    actual,
    deviation: planDeviation(row.source.plan, actual),
    production: {
      version: view.version,
      freshness: view.state.freshness,
      updatedAt: view.state.updatedAt,
      complete: view.figures.complete,
      fact: values,
      plan: view.plan,
      deviation: view.deviation,
      known,
      bonuses: view.bonuses,
      lateAdjustments: view.late,
      byMonth: view.byMonth,
      months: view.state.months,
      profileSource: view.state.profileSource,
      parameterSetId: view.state.parameterSetId,
      profile: view.state.profile,
      problems: problemsOf(view),
    },
  };
}

/** Строка сводного отчёта: те же показатели, причины — без людей. */
export function productionRow(
  row: EconomicsPeriodRow,
  view: ProductionView,
): ProductionReportRow {
  const seen = new Set<string>();
  return {
    projectPeriodId: row.projectPeriodId,
    projectId: row.projectId,
    projectName: row.projectName,
    seqNo: row.seqNo,
    startsOn: row.source.startsOn,
    endsOn: row.source.endsOn,
    responsible: row.responsible,
    fact: view.figures.values,
    plan: view.plan,
    deviation: view.deviation,
    complete: view.figures.complete,
    version: view.version,
    known: view.figures.known,
    bonuses: view.bonuses,
    reasons: problemsOf(view)
      .map((p: ProductionReason): ProductionReason => ({
        code: p.code,
        ...(p.article && { article: p.article }),
        ...(p.month && { month: p.month }),
        ...(p.issue && { issue: p.issue }),
      }))
      .filter((r) => {
        const key = JSON.stringify(r);
        return !seen.has(key) && seen.add(key);
      }),
  };
}
