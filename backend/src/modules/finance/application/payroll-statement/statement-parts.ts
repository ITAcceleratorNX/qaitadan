import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import type { Page, PageRequest } from '../../../../platform/http/page';
import type { BusinessDate } from '../../../../platform/time/business-date';
import type { EnumCode } from '../../../directory';
import type { StatementStatus } from '../../domain/payroll-statement';
import { payrollDirection } from '../payroll-rules-query';

export const PART_CONFIRMATIONS = [
  /** Выплата утверждённой или закрытой ведомости. */
  'CONFIRMED',
  /** Будущая часть: сумму закрепило закрытие, её месяц ещё не собран. */
  'FIXED',
  /** Черновик, проверка или будущая часть без закреплённой суммы. */
  'PRELIMINARY',
] as const;
export type PartConfirmation = (typeof PART_CONFIRMATIONS)[number];

export interface PartFilter {
  readonly directionId: string;
  readonly projectId?: string;
  readonly projectPeriodId?: string;
  /** Месяц работы, первое число. */
  readonly workMonth?: BusinessDate;
  readonly confirmation?: PartConfirmation;
}

/** Одно основание расхода: где учтено, за что и насколько окончательно. */
export interface StatementPart {
  readonly key: string;
  readonly statementId: string;
  /** Месяц ведомости, в которой стоит строка. */
  readonly statementMonth: BusinessDate;
  readonly statementStatus: StatementStatus;
  readonly revision: number;
  readonly kind: EnumCode<'accrualKind'>;
  readonly employeeId: string;
  readonly isPartner: boolean;
  readonly projectId: string | null;
  readonly projectPeriodId: string | null;
  readonly assignmentId: string | null;
  readonly workMonth: BusinessDate;
  readonly amount: string;
  readonly confirmation: PartConfirmation;
  /** Начисление реестра; null — его создаст расчёт следующего месяца с тем же ключом. */
  readonly accrualId: string | null;
  readonly accrualVersion: number | null;
  /** Месяц, закрытие которого передало часть; null — это не перенос. */
  readonly carriedFrom: BusinessDate | null;
}

export abstract class StatementParts {
  abstract list(
    filter: PartFilter,
    page: PageRequest,
  ): Promise<Page<StatementPart>>;
}

/**
 * Чтение ведомостей для экономики и отчёта (этапы 3.4–3.5). Каждое основание выходит один раз:
 * перенос — та же часть в другом месяце, поэтому расход он не повторяет (ТЗ 3.3 §6).
 */
@Injectable()
export class StatementPartsQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly parts: StatementParts,
  ) {}

  async list(
    access: AccessContext,
    { page, limit, ...filter }: PartFilter & PageRequest,
  ): Promise<Page<StatementPart>> {
    await payrollDirection(
      this.txHost.tx,
      access,
      P.ACCRUAL_BASIS_READ,
      filter.directionId,
    );
    return this.parts.list(filter, { page, limit });
  }
}
