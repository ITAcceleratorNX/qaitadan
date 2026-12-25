import type { EnumCode, PayRules } from '../../directory';
import {
  pieceLine,
  type PieceInput,
  type PieceTerm,
} from './accruals/piece-line';
import {
  payPercent,
  type PayPercent,
  type PercentChoice,
  type PercentVolume,
} from './pay-percent';

export type PayrollReadinessCode = EnumCode<'payrollReadiness'>;
/** Причина пропуска одна и та же в команде проекта, расчёте и реестре (ADR-36). */
export type PayrollGap = EnumCode<'accrualBlocker'>;

/** Версия условий оплаты со всем, что нужно расчёту. */
export interface PayrollTerm extends PieceTerm, PayRules {
  readonly fixedAmount: string | null;
  readonly perProjectAmount: string | null;
}

/** Составляющая оплаты: готова ли она к расчёту и чего не хватает. */
export interface PayrollComponent {
  readonly component: EnumCode<'payrollComponent'>;
  readonly readiness: PayrollReadinessCode;
  readonly gaps: readonly PayrollGap[];
  /** Версия условий, из которой взята составляющая; null — её нет. */
  readonly sourceId: string | null;
  /** Согласованный ноль — «0.00», отсутствие суммы — null. */
  readonly amount: string | null;
  /** Только у ставки за проект, к которой применяется процент. */
  readonly payPercent: PayPercent | null;
}

const component = (
  code: PayrollComponent['component'],
  sourceId: string | null,
  gaps: readonly PayrollGap[],
  details: Partial<Pick<PayrollComponent, 'amount' | 'payPercent'>> = {},
): PayrollComponent => ({
  component: code,
  readiness: gaps.length ? 'NEEDS_CLARIFICATION' : 'READY',
  gaps,
  sourceId,
  amount: null,
  payPercent: null,
  ...details,
});
const notApplicable = (
  code: PayrollComponent['component'],
): PayrollComponent => ({
  ...component(code, null, []),
  readiness: 'NOT_APPLICABLE',
});
const when = (missing: boolean, gap: PayrollGap): PayrollGap[] =>
  missing ? [gap] : [];

/** Оклад сотрудника на дату: один, сколько бы ролей у него ни было. */
export const salaryComponent = (term: PayrollTerm | null): PayrollComponent =>
  term
    ? component(
        'SALARY',
        term.id,
        when(term.fixedAmount === null, 'RATE_NOT_AGREED'),
        { amount: term.fixedAmount },
      )
    : notApplicable('SALARY');

/**
 * Комиссия менеджера: процент без базы или события к расчёту не готов (ТЗ 3.1 §8). Условия,
 * которые подходят одинаково, система между собой не выбирает.
 */
export function commissionComponent(
  suitable: readonly PayrollTerm[],
): PayrollComponent {
  const [term, another] = suitable;
  if (!term) return notApplicable('COMMISSION');
  if (another) return component('COMMISSION', null, ['TERM_AMBIGUOUS']);
  return component('COMMISSION', term.id, [
    ...when(term.commissionPercent === null, 'RATE_NOT_AGREED'),
    ...when(term.commissionBase === null, 'COMMISSION_BASE_NOT_SET'),
    ...when(term.commissionEvent === null, 'COMMISSION_EVENT_NOT_SET'),
    ...when(
      term.commissionOnProlongation === null,
      'COMMISSION_PROLONGATION_NOT_SET',
    ),
  ]);
}

export interface AssignmentPay {
  /** Условия отрезка; null — в назначении не выбраны. */
  readonly term: PayrollTerm | null;
  /** Сколько условий сотрудника подходит, когда ничего не выбрано. */
  readonly candidates: number;
  readonly choice: PercentChoice | null;
  readonly volumes: readonly PercentVolume[];
  readonly results: readonly PieceInput['acceptance'][];
}

/** Оплата участия за отрезок: ставка за проект и сдельная часть (ТЗ 3.1 §6). */
export function assignmentComponents(pay: AssignmentPay): PayrollComponent[] {
  const { term } = pay;
  if (!term) {
    const gap = missingTerm(pay.candidates);
    return [
      component('PROJECT_RATE', null, [gap]),
      component('PER_UNIT', null, [gap]),
    ];
  }
  return [projectRate(term, pay), perUnit(term, pay)];
}

/** Подсказывает, где исправить: в карточке сотрудника или в самом назначении. */
function missingTerm(candidates: number): PayrollGap {
  if (candidates === 0) return 'RATE_NOT_AGREED';
  return candidates === 1 ? 'TERM_NOT_SELECTED' : 'TERM_AMBIGUOUS';
}

/** undefined — в этой схеме нет ставки за проект. */
function rateAmount(term: PayrollTerm): string | null | undefined {
  switch (term.scheme) {
    case 'PER_PROJECT':
    case 'FIXED_PLUS_PER_PROJECT':
      return term.perProjectAmount;
    case 'MANUAL':
      return term.fixedAmount;
    default:
      return undefined;
  }
}

function projectRate(
  term: PayrollTerm,
  { choice, volumes }: AssignmentPay,
): PayrollComponent {
  const amount = rateAmount(term);
  if (amount === undefined) return notApplicable('PROJECT_RATE');
  const percent = payPercent(term, choice, volumes);
  return component(
    'PROJECT_RATE',
    term.id,
    [
      ...when(amount === null, 'RATE_NOT_AGREED'),
      ...when(term.rateBasis === null, 'RATE_BASIS_NOT_SET'),
      ...(percent.readiness === 'NEEDS_CLARIFICATION' ? [percent.reason] : []),
    ],
    { amount, payPercent: percent },
  );
}

/** Проверяет и уже принятые работы: тариф и длительность известны только по ним. */
function perUnit(
  term: PayrollTerm,
  { volumes, results }: AssignmentPay,
): PayrollComponent {
  if (term.scheme !== 'PER_UNIT') return notApplicable('PER_UNIT');
  const gaps = new Set<PayrollGap>([
    ...when(
      term.unitRate === null && term.tiers.length === 0,
      'RATE_NOT_AGREED',
    ),
    ...when(
      term.workUnitId !== null &&
        volumes.some(({ workUnitId }) => workUnitId !== term.workUnitId),
      'UNIT_MISMATCH',
    ),
    ...results.flatMap((acceptance) => pieceGaps({ acceptance, term })),
  ]);
  return component('PER_UNIT', term.id, [...gaps], { amount: term.unitRate });
}

const PIECE_GAPS: ReadonlySet<string> = new Set<PayrollGap>([
  'RATE_NOT_AGREED',
  'RATE_CONFLICT',
  'DURATION_MISSING',
  'TIER_MISSING',
  'UNIT_MISMATCH',
]);
const isPieceGap = (code: string): code is PayrollGap => PIECE_GAPS.has(code);
const pieceGaps = (input: PieceInput): PayrollGap[] =>
  (pieceLine(input)?.breakdown.blockers ?? []).flatMap((code) =>
    isPieceGap(code) ? [code] : [],
  );

/** Одна пометка для команды и загрузки: пропуск важнее готовности. */
export function overallReadiness(
  components: readonly PayrollComponent[],
): PayrollReadinessCode {
  const has = (code: PayrollReadinessCode) =>
    components.some(({ readiness }) => readiness === code);
  if (has('NEEDS_CLARIFICATION')) return 'NEEDS_CLARIFICATION';
  return has('READY') ? 'READY' : 'NOT_APPLICABLE';
}
