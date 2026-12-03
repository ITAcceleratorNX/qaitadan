import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, scopeWhere } from '../../../access/policy';
import { pageWindow, toPage } from '../../../platform/http/page';
import { DomainError } from '../../../platform/errors/domain-error';
import { businessDateToUtc } from '../../../platform/time/business-date';
import {
  FinanceQuery,
  type FinanceFilter,
  type ParametersFilter,
} from '../application/finance-query';
import { presentAccrual, presentParameters } from './finance-mapping';
const scopedAccruals = (access: AccessContext) =>
  scopeWhere<Prisma.AccrualWhereInput>(access, P.ACCRUAL_READ, {
    direction: (ids) => ({ project: { directionId: { in: ids } } }),
    scopes: {
      SELF: (ctx) => (ctx.employeeId ? { employeeId: ctx.employeeId } : null),
    },
  });
const INCLUDE = { project: { select: { directionId: true } } } as const;
@Injectable()
export class PrismaFinanceQuery extends FinanceQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }
  async accruals(access: AccessContext, filter: FinanceFilter) {
    const where = {
      AND: [
        scopedAccruals(access),
        {
          employeeId: filter.employeeId,
          projectId: filter.projectId,
          status: filter.status,
          kind: filter.kind,
          accrualMonth: filter.accrualMonth
            ? businessDateToUtc(filter.accrualMonth)
            : undefined,
        },
      ],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.accrual.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ accrualMonth: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.accrual.count({ where }),
    ]);
    return toPage(
      rows.map((row) => presentAccrual(access, row)),
      total,
      filter,
    );
  }
  async accrual(access: AccessContext, id: string) {
    const row = await this.txHost.tx.accrual.findFirst({
      where: { AND: [{ id }, scopedAccruals(access)] },
      include: INCLUDE,
    });
    if (!row) throw new DomainError('NOT_FOUND');
    return presentAccrual(access, row);
  }
  async parameters(access: AccessContext, filter: ParametersFilter) {
    const where = {
      AND: [
        scopeWhere(access, P.FINANCE_PARAMETERS_READ, {
          direction: (ids) => ({ directionId: { in: ids } }),
          scopes: {},
        }),
        { directionId: filter.directionId, status: filter.status },
      ],
    };
    const [rows, total] = await Promise.all([
      this.txHost.tx.financialParameterSet.findMany({
        where,
        orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }],
        ...pageWindow(filter),
      }),
      this.txHost.tx.financialParameterSet.count({ where }),
    ]);
    return toPage(rows.map(presentParameters), total, filter);
  }
}
