import { MoneyDecimal } from '../../../../platform/money/money';
import { economicsFormula, financeDecimal } from '../economics-formula';

/** Почему расчётный факт не посчитан: показывается вместо модельной маржи. */
export type ActualEconomicsGap =
  | 'CHECK_MISSING'
  | 'PARAMETERS_MISSING'
  | 'SALARY_BASE_MISSING'
  | 'LINES_NEED_REVIEW';

export interface ActualEconomicsInput {
  /** Договорный чек периода в KZT. */
  readonly checkAmount: string | null;
  /** Версия финансового профиля, по которой посчитан план (ТЗ финансов §8). */
  readonly profile: {
    readonly taxRate: string;
    readonly plannedProjectsCount: string;
    readonly avgAgencyCheck: string;
    readonly adminExpensesTotal: string;
  } | null;
  /** Проектные, сдельные строки и корректировки периода в KZT (корректировки со знаком). */
  readonly lines: readonly {
    readonly amountKzt: string;
    readonly status: 'DRAFT' | 'APPROVED';
  }[];
  /** Оклад сотрудника за каждый месяц участия и его плановое число проектов. */
  readonly salaryShares: readonly {
    readonly salaryKzt: string;
    readonly plannedProjects: number | null;
  }[];
  /** В периоде есть строки «Требует уточнения». */
  readonly hasLinesNeedingReview: boolean;
}

export type ActualEconomics =
  | {
      readonly status: 'CALCULATED';
      readonly fotApproved: string;
      readonly fotPreliminary: string;
      readonly salaryShare: string;
      readonly fotTotal: string;
      readonly taxAmount: string;
      readonly adminShare: string;
      /** ФОТ + налог + доля адм. расходов */
      readonly costTotal: string;
      readonly margin: string;
      readonly marginPct: string | null;
    }
  | {
      readonly status: 'NOT_CALCULATED';
      readonly reasons: readonly ActualEconomicsGap[];
    };

function gaps(input: ActualEconomicsInput): ActualEconomicsGap[] {
  const reasons: ActualEconomicsGap[] = [];
  if (input.checkAmount === null) reasons.push('CHECK_MISSING');
  if (input.profile === null) reasons.push('PARAMETERS_MISSING');
  if (input.salaryShares.some((share) => !share.plannedProjects))
    reasons.push('SALARY_BASE_MISSING');
  if (input.hasLinesNeedingReview) reasons.push('LINES_NEED_REVIEW');
  return reasons;
}

function total(lines: ActualEconomicsInput['lines'], status: string) {
  return lines
    .filter((line) => line.status === status)
    .reduce(
      (sum, line) => sum.plus(financeDecimal(line.amountKzt, false)),
      new MoneyDecimal(0),
    );
}

/**
 * Расчётный факт периода (ADR-29 D7) той же формулой Excel, что и план: распределённый
 * оклад — оклад / плановое число проектов за каждый месяц участия, плюс проектные и
 * сдельные строки. Налог и адм. доля — по версии профиля плана. Это модель, не прибыль.
 */
export function actualEconomics(input: ActualEconomicsInput): ActualEconomics {
  const reasons = gaps(input);
  const { checkAmount, profile } = input;
  if (reasons.length > 0 || checkAmount === null || profile === null)
    return { status: 'NOT_CALCULATED', reasons };
  const approved = total(input.lines, 'APPROVED');
  const preliminary = total(input.lines, 'DRAFT');
  const lines = approved.plus(preliminary);
  if (lines.lt(0)) throw new RangeError('Negative project FOT');
  const result = economicsFormula({
    checkAmount,
    ...profile,
    roles: [
      ...input.salaryShares.map((share) => ({
        participates: true,
        salary: share.salaryKzt,
        plannedProjects: String(share.plannedProjects),
        ratePerProject: '0',
      })),
      {
        participates: true,
        salary: '0',
        plannedProjects: '1',
        ratePerProject: lines.toFixed(),
      },
    ],
  });
  return {
    status: 'CALCULATED',
    fotApproved: approved.toFixed(2),
    fotPreliminary: preliminary.toFixed(2),
    salaryShare: new MoneyDecimal(result.fotTotal).minus(lines).toFixed(2),
    fotTotal: result.fotTotal,
    taxAmount: result.taxAmount,
    adminShare: result.adminShare,
    costTotal: new MoneyDecimal(checkAmount).minus(result.margin).toFixed(2),
    margin: result.margin,
    marginPct: result.marginPct,
  };
}
