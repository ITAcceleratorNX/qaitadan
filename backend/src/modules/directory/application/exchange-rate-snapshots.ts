import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import { businessDateToUtc } from '../../../platform/time/business-date';

/** Узкий публичный API: документы копируют курс, не получают права изменять справочник. */
@Injectable()
export class ExchangeRateSnapshots {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async get(
    currency: string,
    on: string | null | undefined,
  ): Promise<string | null> {
    if (currency === 'KZT') {
      if (on) throw new DomainError('EXCHANGE_RATE_REQUIRED');
      return null;
    }
    if (!on) throw new DomainError('EXCHANGE_RATE_REQUIRED');
    const row = await this.txHost.tx.exchangeRate.findUnique({
      where: {
        currency_rateDate: { currency, rateDate: businessDateToUtc(on) },
      },
    });
    if (!row) throw new DomainError('EXCHANGE_RATE_REQUIRED');
    return row.rateToKzt.toString();
  }
}
