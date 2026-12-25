import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import {
  type PageRequest,
  pageWindow,
  toPage,
} from '../../../../platform/http/page';
import { BusinessCalendar } from '../../../../platform/time/business-calendar';
import {
  type BusinessDate,
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../../platform/time/business-date';
import {
  allowedActions,
  changesDifference,
  discrepancySummary,
  isLocked,
  statementBlockers,
  statementChanges,
  type StatementTotals,
} from '../../domain/payroll-statement';
import { lastDayOfMonth } from '../../domain/accruals/work-calendar';
import { payrollDirection } from '../payroll-rules-query';
import {
  activeRun,
  presentRun,
} from '../production-payroll/payroll-runs-query';
import {
  accessibleStatement,
  statementRights,
  type StatementRow,
} from './statement-access';
import { type StatementContent, StatementContents } from './statement-content';
import { StatementDiscrepancies } from './statement-discrepancies';
import { StatementRegistry } from './statement-registry';
import { SelfApproval } from './statement-self-approval';

const VERSION_INCLUDE = {
  createdBy: { select: { fullName: true } },
  run: { select: { id: true, versionNo: true } },
} as const;

/** Ведомость месяца: статус, актуальность, итоги целиком и доступные действия (ТЗ 3.3 §5). */
@Injectable()
export class StatementQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly contents: StatementContents,
    private readonly registry: StatementRegistry,
    private readonly selfApproval: SelfApproval,
    private readonly discrepancies: StatementDiscrepancies,
    private readonly calendar: BusinessCalendar,
  ) {}

  /** Месяц направления: расчёт, из которого формируют ведомость, и сама ведомость. */
  async month(access: AccessContext, directionId: string, month: BusinessDate) {
    const db = this.txHost.tx;
    await payrollDirection(db, access, P.ACCRUAL_READ, directionId);
    const [run, period, statement] = await Promise.all([
      activeRun(db, directionId, month),
      db.accrualPeriod.findUnique({
        where: { month: businessDateToUtc(month) },
        select: { status: true },
      }),
      db.payrollStatement.findUnique({
        where: {
          directionId_month: { directionId, month: businessDateToUtc(month) },
        },
        select: { id: true },
      }),
    ]);
    const periodStatus = period?.status ?? 'OPEN';
    const can = statementRights(access, directionId);
    return {
      directionId,
      month,
      periodStatus,
      run: run && presentRun(run),
      canForm:
        !statement && run !== null && periodStatus === 'OPEN' && can.FORM,
      statement: statement && (await this.view(access, statement.id)),
    };
  }

  async view(access: AccessContext, id: string) {
    const db = this.txHost.tx;
    const row = await accessibleStatement(db, access, P.ACCRUAL_READ, id);
    const month = utcToBusinessDate(row.month);
    const [version, state, isApprovalForbidden, found] = await Promise.all([
      db.payrollStatementVersion.findUniqueOrThrow({
        where: {
          statementId_revision: { statementId: id, revision: row.revision },
        },
        include: VERSION_INCLUDE,
      }),
      isLocked(row.status) ? null : this.contents.build(row.directionId, month),
      this.selfApproval.isForbidden({ ...row, month }, access.userId),
      this.discrepancies.of({ ...row, month }),
    ]);
    const totals = version.totals as unknown as StatementTotals;
    const isCurrent =
      isLocked(row.status) || state?.hash === version.contentHash;
    const mismatches =
      state && isCurrent ? await this.contents.mismatches(state.lines) : [];
    const blockers = isLocked(row.status)
      ? []
      : statementBlockers({
          isCurrent,
          totals,
          mismatchCount: mismatches.length,
        });
    const rights = statementRights(access, row.directionId);
    return {
      ...presentHead(row),
      run: version.run,
      composedAt: version.createdAt.toISOString(),
      composedByName: version.createdBy.fullName,
      totals,
      isCurrent,
      update: state && !isCurrent ? await this.update(row, state) : null,
      blockers,
      discrepancies: discrepancySummary(found),
      mismatches: access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {})
        ? mismatches
        : [],
      // Утвердить месяц до его конца можно, но поздние работы станут расхождениями
      isMonthOver: lastDayOfMonth(month) < this.calendar.today(),
      // Кнопку скрываем вместе с причиной: в ведомости есть строка самого пользователя
      isSelfApprovalForbidden: rights.APPROVE && isApprovalForbidden,
      allowedActions: allowedActions(
        row.status,
        { ...rights, APPROVE: rights.APPROVE && !isApprovalForbidden },
        blockers,
      ),
    };
  }

  /** Версии содержания, новые сверху. */
  async versions(access: AccessContext, id: string, page: PageRequest) {
    const db = this.txHost.tx;
    await accessibleStatement(db, access, P.ACCRUAL_READ, id);
    const where = { statementId: id };
    const [rows, total] = await Promise.all([
      db.payrollStatementVersion.findMany({
        where,
        include: VERSION_INCLUDE,
        orderBy: { revision: 'desc' },
        ...pageWindow(page),
      }),
      db.payrollStatementVersion.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        revision: row.revision,
        run: row.run,
        totals: row.totals as unknown as StatementTotals,
        composedByName: row.createdBy.fullName,
        composedAt: row.createdAt.toISOString(),
      })),
      total,
      page,
    );
  }

  /** История решений, последние сверху. */
  async events(access: AccessContext, id: string, page: PageRequest) {
    const db = this.txHost.tx;
    await accessibleStatement(db, access, P.ACCRUAL_READ, id);
    const where = { statementId: id };
    const [rows, total] = await Promise.all([
      db.payrollStatementEvent.findMany({
        where,
        include: { actor: { select: { fullName: true } } },
        // При равном времени — по ходу согласования: порядок действий задан перечислением
        orderBy: [
          { revision: 'desc' },
          { createdAt: 'desc' },
          { action: 'desc' },
          { id: 'desc' },
        ],
        ...pageWindow(page),
      }),
      db.payrollStatementEvent.count({ where }),
    ]);
    return toPage(
      rows.map((row) => ({
        id: row.id,
        revision: row.revision,
        action: row.action,
        fromStatus: row.fromStatus,
        toStatus: row.toStatus,
        reason: row.reason,
        actorName: row.actor.fullName,
        createdAt: row.createdAt.toISOString(),
      })),
      total,
      page,
    );
  }

  /** Что изменится, если обновить ведомость из действующего расчёта. */
  private async update(
    { id, revision }: StatementRow,
    { run, lines }: StatementContent,
  ) {
    const changes = statementChanges(
      await this.registry.compared({ statementId: id, revision }),
      lines,
    );
    return {
      runId: run.id,
      runVersionNo: run.versionNo,
      changedCount: changes.length,
      difference: changesDifference(changes),
    };
  }
}

const presentHead = (row: StatementRow) => ({
  id: row.id,
  directionId: row.directionId,
  directionName: row.direction.name,
  month: utcToBusinessDate(row.month),
  status: row.status,
  revision: row.revision,
  version: row.version,
  approvedByName: row.approvedBy?.fullName ?? null,
  approvedAt: row.approvedAt?.toISOString() ?? null,
  closedByName: row.closedBy?.fullName ?? null,
  closedAt: row.closedAt?.toISOString() ?? null,
  updatedAt: row.updatedAt.toISOString(),
});
