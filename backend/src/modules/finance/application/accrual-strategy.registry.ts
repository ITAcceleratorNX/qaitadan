import { Inject, Injectable } from '@nestjs/common';
import { DomainError } from '../../../platform/errors/domain-error';
import type {
  AccrualStrategy,
  PaymentScheme,
} from '../domain/accrual-strategy';

export const ACCRUAL_STRATEGIES = Symbol('ACCRUAL_STRATEGIES');
/** Добавление схемы — новая стратегия; расчёт не зависит от Nest/Prisma. */
@Injectable()
export class AccrualStrategyRegistry {
  private readonly byScheme = new Map<PaymentScheme, AccrualStrategy>();
  constructor(
    @Inject(ACCRUAL_STRATEGIES) strategies: readonly AccrualStrategy[],
  ) {
    for (const strategy of strategies) {
      if (this.byScheme.has(strategy.scheme))
        throw new Error(`Duplicate accrual strategy: ${strategy.scheme}`);
      this.byScheme.set(strategy.scheme, strategy);
    }
  }
  get(scheme: PaymentScheme): AccrualStrategy {
    const strategy = this.byScheme.get(scheme);
    if (!strategy) throw new DomainError('PAYMENT_SCHEME_NOT_SUPPORTED');
    return strategy;
  }
}
