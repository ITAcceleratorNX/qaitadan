import { Injectable } from '@nestjs/common';
import { Transactional, TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../platform/http/page';
import { BusinessCalendar } from '../../../platform/time/business-calendar';
import type { BusinessDate } from '../../../platform/time/business-date';
import {
  commissionComponent,
  overallReadiness,
  type PayrollReadinessCode,
  salaryComponent,
} from '../domain/payroll-components';
import { PayrollInputSources } from './payroll-input-sources';
import { activeOn, PayrollInputs, salaryOn } from './payroll-inputs';
import { payrollDirection } from './payroll-rules-query';

export interface PayrollInputsFilter extends PageRequest {
  readonly directionId: string;
  readonly projectId?: string;
  readonly periodId?: string;
  readonly date?: BusinessDate;
  readonly readiness?: PayrollReadinessCode;
}

/** Все запросы ответа видят один снимок базы: объёмы и условия согласованы между собой. */
const SNAPSHOT = { isolationLevel: 'RepeatableRead' } as const;

/**
 * Служебное чтение входных данных для расчёта 3.2 (ТЗ Production 3.1 §6). Готовность считается
 * в приложении, поэтому страница берётся из готового списка направления.
 */
@Injectable()
export class PayrollInputsQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly inputs: PayrollInputs,
    private readonly sources: PayrollInputSources,
    private readonly calendar: BusinessCalendar,
  ) {}

  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async assignments(access: AccessContext, filter: PayrollInputsFilter) {
    const { directionId, projectId, periodId } = filter;
    await this.assertReadable(access, directionId);
    const asOf = filter.date ?? this.calendar.today();
    const rows = await this.inputs.collect({
      directionId,
      projectId,
      // Выбранный период важнее даты: его читают и после окончания
      ...(periodId ? { periodId } : { date: asOf }),
    });
    return page(
      rows.map((row) => ({ asOf, ...row })),
      filter,
    );
  }

  /** Оклад и комиссия — у сотрудника: две роли в проектах не дают второй оклад. */
  @Transactional<TransactionalAdapterPrisma>(SNAPSHOT)
  async employees(
    access: AccessContext,
    filter: Omit<PayrollInputsFilter, 'projectId' | 'periodId'>,
  ) {
    const { directionId } = filter;
    await this.assertReadable(access, directionId);
    const asOf = filter.date ?? this.calendar.today();
    const people = await this.sources.paidEmployees(directionId, asOf);
    const terms = await this.sources.baseTerms(
      people.map(({ employeeId }) => employeeId),
    );
    const rows = people.map((recipient) => {
      const { employeeId } = recipient;
      const salary = salaryOn(terms, employeeId, asOf);
      const commissions = terms.filter(
        (row) =>
          row.employeeId === employeeId &&
          row.term.scheme === 'COMMISSION' &&
          (row.directionId === null || row.directionId === directionId) &&
          activeOn(asOf)(row),
      );
      // Условие для этого направления точнее общего
      const own = commissions.filter((row) => row.directionId !== null);
      const suitable = (own.length ? own : commissions).map((row) => row.term);
      const components = [
        salaryComponent(salary),
        commissionComponent(suitable),
      ];
      return {
        asOf,
        recipient,
        components,
        commission: suitable.length === 1 ? (suitable[0] ?? null) : null,
        readiness: overallReadiness(components),
      };
    });
    return page(rows, filter);
  }

  private assertReadable(access: AccessContext, directionId: string) {
    return payrollDirection(
      this.txHost.tx,
      access,
      P.ACCRUAL_BASIS_READ,
      directionId,
    );
  }
}

function page<Row extends { readonly readiness: PayrollReadinessCode }>(
  rows: readonly Row[],
  filter: PageRequest & { readonly readiness?: PayrollReadinessCode },
) {
  const { skip, take } = pageWindow(filter);
  const found = filter.readiness
    ? rows.filter(({ readiness }) => readiness === filter.readiness)
    : rows;
  return toPage(found.slice(skip, skip + take), found.length, filter);
}
