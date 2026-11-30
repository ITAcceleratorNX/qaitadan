import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { AccessContext } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';

export interface NewExchangeRate {
  readonly currency: string;
  readonly rateDate: BusinessDate;
  /** Число строкой, чтобы не терять точность. */
  readonly rateToKzt: string;
}

export interface ExchangeRateFilter extends PageRequest {
  readonly currency?: string;
  readonly from?: BusinessDate;
  readonly to?: BusinessDate;
}

const SELECT = {
  id: true,
  currency: true,
  rateDate: true,
  rateToKzt: true,
  source: true,
} as const;

/**
 * Курсы к тенге: один курс на валюту и дату. Документ хранит свой снимок курса, поэтому
 * исправление ошибки в справочнике не меняет уже созданные документы.
 */
@Injectable()
export class ExchangeRatesService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly audit: AuditWriter,
  ) {}

  async findAll({ currency, from, to, ...page }: ExchangeRateFilter) {
    const where = {
      currency,
      rateDate: {
        gte: from && businessDateToUtc(from),
        lte: to && businessDateToUtc(to),
      },
    };
    const { exchangeRate } = this.txHost.tx;
    const [items, total] = await Promise.all([
      exchangeRate.findMany({
        where,
        select: SELECT,
        orderBy: [{ rateDate: 'desc' }, { currency: 'asc' }],
        ...pageWindow(page),
      }),
      exchangeRate.count({ where }),
    ]);
    return toPage(items.map(toView), total, page);
  }

  create(
    { userId }: AccessContext,
    { currency, rateDate, rateToKzt }: NewExchangeRate,
  ) {
    return this.txHost.withTransaction(async () => {
      const created = toView(
        await this.txHost.tx.exchangeRate.create({
          data: {
            currency,
            rateDate: businessDateToUtc(rateDate),
            rateToKzt,
            createdById: userId,
          },
          select: SELECT,
        }),
      );
      await this.audit.recordChange({
        entityType: 'ExchangeRate',
        entityId: created.id,
        before: null,
        after: created,
      });
      return created;
    });
  }

  /** Исправляет значение. Валюту и дату изменить нельзя: для них нужен другой курс. */
  correct(id: string, rateToKzt: string) {
    return this.txHost.withTransaction(async () => {
      const rates = this.txHost.tx.exchangeRate;
      const before = await rates.findUnique({ where: { id }, select: SELECT });
      if (!before) throw new DomainError('NOT_FOUND');

      const after = toView(
        await rates.update({
          where: { id },
          // Исправленный вручную курс больше не официальный
          data: { rateToKzt, source: 'MANUAL' },
          select: SELECT,
        }),
      );
      await this.audit.recordChange({
        entityType: 'ExchangeRate',
        entityId: id,
        before: toView(before),
        after,
      });
      return after;
    });
  }
}

function toView<
  T extends { rateDate: Date; rateToKzt: { toString(): string } },
>(rate: T) {
  return {
    ...rate,
    rateDate: utcToBusinessDate(rate.rateDate),
    rateToKzt: rate.rateToKzt.toString(),
  };
}
