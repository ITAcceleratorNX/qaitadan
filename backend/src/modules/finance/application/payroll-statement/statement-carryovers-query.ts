import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { type PageRequest, toPage } from '../../../../platform/http/page';
import { utcToBusinessDate } from '../../../../platform/time/business-date';
import type { CarryoverState } from '../../domain/payroll-statement';
import { accessibleStatement } from './statement-access';
import { StatementClosing } from './statement-closing';
import { StatementRegistry } from './statement-registry';

export interface CarryoversQuery extends PageRequest {
  readonly state?: CarryoverState;
}

/** Остатки ведомости: что уже передано и что произойдёт при закрытии (ТЗ 3.3 §4–5). */
@Injectable()
export class StatementCarryoversQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly closing: StatementClosing,
    private readonly registry: StatementRegistry,
  ) {}

  async list(
    access: AccessContext,
    id: string,
    { state, ...page }: CarryoversQuery,
  ) {
    const row = await accessibleStatement(
      this.txHost.tx,
      access,
      P.ACCRUAL_BASIS_READ,
      id,
    );
    const plans = (
      await this.closing.plan({ ...row, month: utcToBusinessDate(row.month) })
    ).filter((plan) => !state || plan.state === state);
    const start = (page.page - 1) * page.limit;
    const shown = plans.slice(start, start + page.limit);
    const { recipients, projects } = await this.registry.names({
      employees: shown.map(({ employeeId }) => employeeId),
      projects: shown.flatMap(({ projectId }) => projectId ?? []),
    });
    return toPage(
      shown.flatMap((plan) => {
        const { target } = plan;
        const recipient = recipients.get(plan.employeeId);
        return recipient
          ? [
              {
                key: plan.key,
                recipient,
                project: projects.get(plan.projectId ?? '') ?? null,
                targetMonth: plan.targetMonth,
                amount: plan.amount,
                isAmountFixed: plan.isAmountFixed,
                state: plan.state,
                target: target && {
                  statementId: target.statementId,
                  status: target.status,
                  amount: target.amount,
                },
                difference: plan.difference,
              },
            ]
          : [];
      }),
      plans.length,
      page,
    );
  }
}
