import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { AuditWriter } from '../../../../platform/audit/audit-writer';
import { DomainError } from '../../../../platform/errors/domain-error';
import { BusinessCalendar } from '../../../../platform/time/business-calendar';
import {
  type BusinessDate,
  businessDateToUtc,
  firstDayOfMonth,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import { EmployeesFacade } from '../../../directory';
import {
  choiceFor,
  type SalaryDirectionChoice,
} from '../../domain/payroll-statement';
import { PayrollChanges } from '../production-payroll/payroll-changes';
import { PayrollRunStore } from '../production-payroll/payroll-run-store';
import { EmployeeHomes } from './employee-homes';

export interface SalaryDirectionInput {
  /** Номер последней записи, которую видел пользователь; null — записей ещё не было. */
  readonly expectedVersion: number | null;
  readonly directionId: string;
  readonly effectiveMonth: BusinessDate;
  readonly reason: string;
}

/**
 * В чьей ведомости учитывается общий оклад сотрудника нескольких направлений Production
 * (ADR-37 п. 3).
 * Записи только добавляются. За месяц, где оклад уже попал в утверждённую ведомость, выбор не
 * меняется: иначе оклад заплатили бы дважды или не заплатили совсем.
 */
@Injectable()
export class SalaryDirectionsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly employees: EmployeesFacade,
    private readonly homes: EmployeeHomes,
    private readonly runs: PayrollRunStore,
    private readonly changes: PayrollChanges,
    private readonly audit: AuditWriter,
    private readonly calendar: BusinessCalendar,
  ) {}

  async view(access: AccessContext, employeeId: string) {
    await this.employees.assertInScope(access, P.COMPENSATION_READ, employeeId);
    const [directions, versions] = await Promise.all([
      this.txHost.tx.direction.findMany({
        where: { adwavePay: false, employees: { some: { employeeId } } },
        select: { id: true, name: true },
        orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      }),
      this.versions(employeeId),
    ]);
    const month = firstDayOfMonth(this.calendar.today());
    const choice = choiceFor(versions, month)?.directionId;
    const current =
      directions.length === 1
        ? directions[0]
        : directions.find(({ id }) => id === choice);
    return {
      employeeId,
      month,
      directions,
      isRequired: directions.length > 1,
      currentDirectionId: current?.id ?? null,
      versions,
    };
  }

  async choose(
    access: AccessContext,
    employeeId: string,
    { expectedVersion, reason, ...input }: SalaryDirectionInput,
  ) {
    await this.txHost.withTransaction(async () => {
      await this.employees.assertInScope(
        access,
        P.COMPENSATION_WRITE,
        employeeId,
      );
      await this.employees.assertEditable(employeeId);
      const directionId = input.directionId.toLowerCase();
      const effectiveMonth = firstDayOfMonth(input.effectiveMonth);
      const found = (await this.homes.choices([employeeId])).get(employeeId);
      // AdWave обычный оклад не платит
      const memberships = (found?.memberships ?? []).filter(
        ({ adwavePay }) => !adwavePay,
      );
      if (!memberships.some((own) => own.directionId === directionId))
        throw new DomainError('SALARY_DIRECTION_INVALID');
      // Утверждение ведомости держит ту же блокировку: выбор не изменится посередине
      for (const own of memberships.map((item) => item.directionId).sort())
        await this.runs.lockDirection(own);
      const versions = await this.versions(employeeId);
      const previous = versions[0] ?? null;
      if ((previous?.versionNo ?? null) !== expectedVersion)
        throw new DomainError('CONCURRENT_MODIFICATION');
      const next = {
        directionId,
        effectiveMonth,
        versionNo: (expectedVersion ?? 0) + 1,
      };
      await this.assertMonthsOpen(employeeId, versions, next);
      const { id } = await this.txHost.tx.salaryStatementDirection.create({
        data: {
          ...next,
          employeeId,
          effectiveMonth: businessDateToUtc(effectiveMonth),
          reason,
          createdById: access.userId,
        },
      });
      await this.audit.recordChange({
        entityType: 'SalaryStatementDirection',
        entityId: id,
        before: previous && {
          directionId: previous.directionId,
          effectiveMonth: previous.effectiveMonth,
        },
        after: { employeeId, directionId, effectiveMonth },
        reason,
      });
      await this.changes.ofEmployee({
        source: 'SALARY_DIRECTION',
        sourceId: id,
        employeeId,
      });
    });
    return this.view(access, employeeId);
  }

  /** Утверждённые месяцы, где новая запись изменила бы место оклада. */
  private async assertMonthsOpen(
    employeeId: string,
    before: readonly SalaryDirectionChoice[],
    next: SalaryDirectionChoice,
  ) {
    const lines = await this.txHost.tx.$queryRaw<{ month: Date }[]>`
      SELECT DISTINCT s.month FROM payroll_statement_lines l
      JOIN payroll_statements s ON s.id = l.statement_id AND s.revision = l.revision
      WHERE l.employee_id = ${employeeId}::uuid AND l.kind = 'SALARY'
        AND s.status IN ('APPROVED', 'CLOSED')
        AND s.month >= ${businessDateToUtc(next.effectiveMonth)}::date
      ORDER BY s.month`;
    const months = lines
      .map(({ month }) => utcToBusinessDate(month))
      .filter(
        (month) =>
          choiceFor(before, month)?.directionId !==
          choiceFor([...before, next], month)?.directionId,
      );
    if (months.length)
      throw new DomainError('SALARY_DIRECTION_MONTH_LOCKED', { months });
  }

  private async versions(employeeId: string) {
    const rows = await this.txHost.tx.salaryStatementDirection.findMany({
      where: { employeeId },
      include: {
        direction: { select: { name: true } },
        createdBy: { select: { fullName: true } },
      },
      orderBy: { versionNo: 'desc' },
    });
    return rows.map((row) => ({
      versionNo: row.versionNo,
      directionId: row.directionId,
      directionName: row.direction.name,
      effectiveMonth: utcToBusinessDate(row.effectiveMonth),
      reason: row.reason,
      createdByName: row.createdBy.fullName,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
