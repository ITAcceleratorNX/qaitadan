import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { DomainError } from '../../../../platform/errors/domain-error';
import {
  type BusinessDate,
  businessDateToUtc,
} from '../../../../platform/time/business-date';
import { employeeHome } from '../../domain/payroll-statement';
import { EmployeeHomes } from './employee-homes';

/** Начисление, которое хотят добавить или изменить. */
export interface AccrualTarget {
  readonly employeeId: string;
  readonly projectId: string | null;
  /** Оклад или поправка к нему: их учитывает направление из карточки сотрудника. */
  readonly toSalary: boolean;
}

/**
 * Утверждённая ведомость закрывает месяц своего направления (ADR-37 п. 5). Вызывается после
 * блокировки расчётного месяца: утверждение держит её же, поэтому ответ не устареет до записи.
 */
@Injectable()
export class StatementLocks {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly homes: EmployeeHomes,
  ) {}

  async isMonthLocked(
    directionId: string,
    month: BusinessDate,
  ): Promise<boolean> {
    return (
      (await this.txHost.tx.payrollStatement.count({
        where: {
          directionId,
          month: businessDateToUtc(month),
          status: { in: ['APPROVED', 'CLOSED'] },
        },
      })) > 0
    );
  }

  async isLocked(month: BusinessDate, target: AccrualTarget): Promise<boolean> {
    const directionId = await this.countedIn(month, target);
    return directionId !== null && this.isMonthLocked(directionId, month);
  }

  async assertOpen(month: BusinessDate, target: AccrualTarget): Promise<void> {
    if (await this.isLocked(month, target))
      throw new DomainError('PAYROLL_STATEMENT_LOCKED');
  }

  /** Месяц, который закрывают ведомостями, нельзя подтвердить целиком на всю компанию. */
  async assertNoStatements(month: BusinessDate): Promise<void> {
    const statements = await this.txHost.tx.payrollStatement.count({
      where: { month: businessDateToUtc(month) },
    });
    if (statements) throw new DomainError('ACCRUAL_PERIOD_HAS_STATEMENT');
  }

  /** Направление, в ведомость которого войдёт начисление; null — пока ни в какую. */
  private async countedIn(
    month: BusinessDate,
    { employeeId, projectId, toSalary }: AccrualTarget,
  ): Promise<string | null> {
    if (projectId) {
      const project = await this.txHost.tx.project.findUniqueOrThrow({
        where: { id: projectId },
        select: { directionId: true },
      });
      return project.directionId;
    }
    const found = (await this.homes.choices([employeeId])).get(employeeId);
    // Ответ не зависит от того, из какого направления смотреть
    const viewpoint = found?.memberships[0]?.directionId;
    if (!found || !viewpoint) return null;
    const { salary, general } = employeeHome(
      viewpoint,
      month,
      found.memberships,
      found.choices,
    );
    const home = toSalary ? salary : general;
    if (home.kind === 'UNDECIDED') return null;
    return home.kind === 'ELSEWHERE' ? home.directionId : viewpoint;
  }
}
