import { isBusinessDate } from '../../../platform/time/business-date';
import { Money } from '../../../platform/money/money';
import { DomainError } from '../../../platform/errors/domain-error';
import { financeDecimal } from './economics-formula';

export type PaymentScheme =
  'FIXED' | 'PER_PROJECT' | 'FIXED_PLUS_PER_PROJECT' | 'PER_UNIT' | 'MANUAL';
export type EarnedKind = 'SALARY' | 'PROJECT_RATE' | 'PER_UNIT';
export interface AccrualInput {
  readonly employeeId: string;
  readonly accrualMonth: string;
  readonly currency: string;
  readonly fixedAmount?: string | null;
  readonly perProjectAmount?: string | null;
  readonly unitRate?: string | null;
  readonly projectId?: string;
  readonly acceptance?: { readonly id: string; readonly volume: string };
}
export interface AccrualDraft {
  readonly kind: EarnedKind;
  readonly amount: string;
  readonly currency: string;
  readonly projectId: string | null;
  readonly taskAcceptanceId: string | null;
  readonly idempotencyKey: string;
}
export interface AccrualStrategy {
  readonly scheme: PaymentScheme;
  calculate(input: AccrualInput): readonly AccrualDraft[];
}
function amount(value: string | null | undefined, currency: string) {
  if (value === undefined || value === null)
    throw new DomainError('FINANCE_INPUT_INVALID');
  return Money.of(financeDecimal(value), currency);
}
export class FixedAccrualStrategy implements AccrualStrategy {
  readonly scheme = 'FIXED';
  calculate(input: AccrualInput): readonly AccrualDraft[] {
    if (
      !isBusinessDate(input.accrualMonth) ||
      !input.accrualMonth.endsWith('-01')
    )
      throw new DomainError('FINANCE_INPUT_INVALID');
    return [
      {
        kind: 'SALARY',
        amount: amount(input.fixedAmount, input.currency).toString(),
        currency: input.currency,
        projectId: null,
        taskAcceptanceId: null,
        idempotencyKey: `salary:${input.employeeId}:${input.accrualMonth.slice(0, 7)}`,
      },
    ];
  }
}
export class ProjectAccrualStrategy implements AccrualStrategy {
  readonly scheme = 'PER_PROJECT';
  calculate(input: AccrualInput): readonly AccrualDraft[] {
    if (
      !input.projectId ||
      !isBusinessDate(input.accrualMonth) ||
      !input.accrualMonth.endsWith('-01')
    )
      throw new DomainError('FINANCE_INPUT_INVALID');
    // Область выплаты за проект, правила неполного месяца определит финансовое ТЗ.
    return [
      {
        kind: 'PROJECT_RATE',
        amount: amount(input.perProjectAmount, input.currency).toString(),
        currency: input.currency,
        projectId: input.projectId,
        taskAcceptanceId: null,
        idempotencyKey: `project:${input.employeeId}:${input.projectId}:${input.accrualMonth}`,
      },
    ];
  }
}
export class MixedAccrualStrategy implements AccrualStrategy {
  readonly scheme = 'FIXED_PLUS_PER_PROJECT';
  calculate(input: AccrualInput) {
    return [
      ...new FixedAccrualStrategy().calculate(input),
      ...new ProjectAccrualStrategy().calculate(input),
    ];
  }
}
export class UnitAccrualStrategy implements AccrualStrategy {
  readonly scheme = 'PER_UNIT';
  calculate(input: AccrualInput): readonly AccrualDraft[] {
    if (
      !input.acceptance ||
      !input.projectId ||
      financeDecimal(input.acceptance.volume).lte(0)
    )
      throw new DomainError('FINANCE_INPUT_INVALID');
    return [
      {
        kind: 'PER_UNIT',
        amount: amount(input.unitRate, input.currency)
          .multiply(input.acceptance.volume)
          .toString(),
        currency: input.currency,
        projectId: input.projectId,
        taskAcceptanceId: input.acceptance.id,
        idempotencyKey: `acceptance:${input.acceptance.id}:PER_UNIT`,
      },
    ];
  }
}
export class ManualAccrualStrategy implements AccrualStrategy {
  readonly scheme = 'MANUAL';
  calculate(): readonly AccrualDraft[] {
    return [];
  }
}
