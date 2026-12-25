import { Injectable } from '@nestjs/common';
import { DomainError } from '../../../platform/errors/domain-error';
import type { BusinessDate } from '../../../platform/time/business-date';
import { ExchangeRateSnapshots } from '../../directory';
import type { FxRate } from '../domain/accruals/accrual-line';

/** Курс для начисления; его нет — строка потребует уточнения (FX_RATE_MISSING), а не ошибки. */
@Injectable()
export class AccrualRates {
  constructor(private readonly rates: ExchangeRateSnapshots) {}

  async find(currency: string, on: BusinessDate): Promise<FxRate | null> {
    if (currency === 'KZT') return null;
    try {
      const rate = await this.rates.get(currency, on);
      return rate === null ? null : { rate, date: on };
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'EXCHANGE_RATE_REQUIRED'
      )
        return null;
      throw error;
    }
  }
}
