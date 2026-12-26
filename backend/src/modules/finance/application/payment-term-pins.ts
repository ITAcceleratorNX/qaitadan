import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';

import { closestTerms } from '../domain/closest-terms';

/** Условия оплаты, закреплённые в назначении: сводка для карточки команды. */
export interface PinnedPaymentTerm {
  readonly id: string;
  readonly scheme: string;
  readonly fixedAmount: string | null;
  readonly perProjectAmount: string | null;
  readonly unitRate: string | null;
  readonly workUnitId: string | null;
  readonly currency: string;
  readonly validFrom: string;
  readonly validTo: string | null;
  /** Индивидуальные условия этого назначения (ручная ставка), а не базовые */
  readonly individual: boolean;
  readonly tierBasis: string;
  /** Правила ставки (ADR-35 п. 3); null — не выбрано */
  readonly rateBasis: string | null;
  readonly payPercentSource: string | null;
  readonly overLimitRule: string | null;
}

const active = (day: Date) => ({
  validFrom: { lte: day },
  OR: [{ validTo: null }, { validTo: { gte: day } }],
});

/**
 * Закрепление версии условий оплаты в назначении (ТЗ проектов §4.1, §5; ADR-27 D5).
 * Закреплённая версия не меняется новыми версиями справочника. Начисления здесь не считаются.
 */
@Injectable()
export class PaymentTermPins {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}

  /**
   * Базовые условия сотрудника на дату для специализации и направления. Берутся самые точные;
   * если на этом уровне вариантов несколько (разные схемы), выбирать за человека нельзя — null.
   * В направлении с оплатой AdWave обычных условий нет: там свои ставки (`AdwaveRates`).
   */
  async pinnable(
    employeeId: string,
    specializationId: string | null,
    directionId: string,
    date: string,
  ): Promise<string | null> {
    const adwave = await this.txHost.tx.direction.count({
      where: { id: directionId, adwavePay: true },
    });
    if (adwave) return null;
    const rows = await this.txHost.tx.paymentTerm.findMany({
      where: {
        AND: [
          // Комиссия не относится к участию в команде
          { employeeId, assignmentId: null, scheme: { not: 'COMMISSION' } },
          active(businessDateToUtc(date)),
          {
            OR: specializationId
              ? [{ specializationId }, { specializationId: null }]
              : [{ specializationId: null }],
          },
          { OR: [{ directionId }, { directionId: null }] },
        ],
      },
      select: { id: true, specializationId: true, directionId: true },
    });
    const [only, another] = closestTerms(rows, {
      specializationId,
      directionId,
    });
    return only && !another ? only.id : null;
  }

  /** Выбор вручную: условия этого сотрудника, действующие на дату, базовые или этого назначения. */
  async assertPinnable(
    employeeId: string,
    termId: string,
    assignmentId: string,
    date: string,
  ) {
    const found = await this.txHost.tx.paymentTerm.count({
      where: {
        AND: [
          { id: termId, employeeId, scheme: { not: 'COMMISSION' } },
          { OR: [{ assignmentId: null }, { assignmentId }] },
          active(businessDateToUtc(date)),
        ],
      },
    });
    if (!found) throw new DomainError('ASSIGNMENT_PAYMENT_TERM_INVALID');
  }

  async summaries(ids: readonly string[]) {
    if (!ids.length) return new Map<string, PinnedPaymentTerm>();
    const rows = await this.txHost.tx.paymentTerm.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: {
        id: true,
        scheme: true,
        fixedAmount: true,
        perProjectAmount: true,
        unitRate: true,
        workUnitId: true,
        currency: true,
        validFrom: true,
        validTo: true,
        assignmentId: true,
        tierBasis: true,
        rateBasis: true,
        payPercentSource: true,
        overLimitRule: true,
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        {
          id: row.id,
          scheme: row.scheme,
          fixedAmount: row.fixedAmount?.toFixed(2) ?? null,
          perProjectAmount: row.perProjectAmount?.toFixed(2) ?? null,
          unitRate: row.unitRate?.toFixed(2) ?? null,
          workUnitId: row.workUnitId,
          currency: row.currency,
          validFrom: utcToBusinessDate(row.validFrom),
          validTo: row.validTo && utcToBusinessDate(row.validTo),
          individual: row.assignmentId !== null,
          tierBasis: row.tierBasis,
          rateBasis: row.rateBasis,
          payPercentSource: row.payPercentSource,
          overLimitRule: row.overLimitRule,
        },
      ]),
    );
  }
}
