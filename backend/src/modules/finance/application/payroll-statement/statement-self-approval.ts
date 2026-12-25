import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import type { BusinessDate } from '../../../../platform/time/business-date';
import { PayrollRulesQuery } from '../payroll-rules-query';

/** Можно ли утвердить ведомость со своей строкой: решают правила зарплаты направления. */
@Injectable()
export class SelfApproval {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly rules: PayrollRulesQuery,
  ) {}

  async isForbidden(
    statement: {
      readonly id: string;
      readonly directionId: string;
      readonly month: BusinessDate;
      readonly revision: number;
    },
    userId: string,
  ): Promise<boolean> {
    const { id, directionId, month, revision } = statement;
    const { rules } = await this.rules.forMonth(directionId, month);
    if (rules.statementSelfApproval) return false;
    const own = await this.txHost.tx.payrollStatementLine.count({
      where: {
        statementId: id,
        revision,
        section: { in: ['CURRENT', 'INCOMING'] },
        employee: { userId },
      },
    });
    return own > 0;
  }
}
