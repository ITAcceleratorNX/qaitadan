import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  utcToBusinessDate as day,
} from '../../../../platform/time/business-date';
import { CarryoverStore } from '../../application/payroll-statement/carryover-store';
import type { StatementVersionRef } from '../../application/payroll-statement/statement-registry';
import type { BreakdownDetails } from '../../domain/accruals/accrual-line';
import type {
  CarryoverPlan,
  CarryoverTarget,
  FutureLine,
} from '../../domain/payroll-statement';

@Injectable()
export class PrismaCarryoverStore extends CarryoverStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async futureLines(version: StatementVersionRef): Promise<FutureLine[]> {
    const rows = await this.txHost.tx.payrollStatementLine.findMany({
      where: { ...version, section: 'FUTURE' },
      orderBy: [{ workMonth: 'asc' }, { lineKey: 'asc' }],
    });
    return rows.map((row) => ({
      key: row.lineKey,
      kind: row.kind,
      employeeId: row.employeeId,
      projectId: row.projectId,
      projectPeriodId: row.projectPeriodId,
      assignmentId: row.assignmentId,
      workMonth: day(row.workMonth),
      // Сумма будущей части есть всегда: ck_payroll_statement_lines_section
      amount: row.amount?.toFixed(2) ?? '0.00',
      details: row.details as unknown as BreakdownDetails,
    }));
  }

  async recorded(keys: readonly string[]) {
    const rows = await this.txHost.tx.payrollCarryover.findMany({
      where: { lineKey: { in: [...keys] } },
      select: {
        statementId: true,
        lineKey: true,
        amount: true,
        isAmountFixed: true,
      },
    });
    return new Map(
      rows.map(({ lineKey, amount, ...row }) => [
        lineKey,
        { ...row, amount: amount.toFixed(2) },
      ]),
    );
  }

  async targets(
    directionId: string,
    parts: readonly Pick<FutureLine, 'key' | 'workMonth'>[],
  ) {
    const keys = parts.map(({ key }) => key);
    const months = parts.map(({ workMonth }) => workMonth);
    // Поправку могли снять, пока её месяц открыт: такая ничего не исправляет
    const rows = await this.txHost.tx.$queryRaw<
      (CarryoverTarget & { key: string })[]
    >`
      SELECT part.key, s.id::text AS "statementId", s.status::text AS status,
        l.amount::text AS amount, l.accrual_id::text AS "accrualId",
        (SELECT COALESCE(sum(c.amount), 0)::numeric(14, 2)::text
          FROM payroll_statement_corrections c JOIN accruals a ON a.id = c.accrual_id
          WHERE c.statement_id = s.id AND c.line_key = part.key AND a.status <> 'CANCELLED'
        ) AS corrected
      FROM unnest(${keys}::text[], ${months}::date[]) AS part (key, month)
      JOIN payroll_statements s ON s.direction_id = ${directionId}::uuid AND s.month = part.month
      LEFT JOIN payroll_statement_lines l ON l.statement_id = s.id AND l.revision = s.revision
        AND l.line_key = part.key AND l.section IN ('CURRENT', 'INCOMING')`;
    return new Map(rows.map(({ key, ...target }) => [key, target]));
  }

  async add(
    { statementId, revision, month }: Parameters<CarryoverStore['add']>[0],
    plans: readonly CarryoverPlan[],
    at: Date,
  ) {
    await this.txHost.tx.payrollCarryover.createMany({
      data: plans.map(({ key, targetMonth, amount, isAmountFixed }) => ({
        statementId,
        revision,
        lineKey: key,
        sourceMonth: businessDateToUtc(month),
        targetMonth: businessDateToUtc(targetMonth),
        amount,
        isAmountFixed,
        createdAt: at,
      })),
    });
  }

  async unsettled({ statementId, revision }: StatementVersionRef) {
    const [{ broken }] = await this.txHost.tx.$queryRaw<[{ broken: number }]>`
      SELECT count(*)::int AS broken
      FROM (
        SELECT accrual_id, amount FROM payroll_statement_lines
        WHERE statement_id = ${statementId}::uuid AND revision = ${revision}
          AND section IN ('CURRENT', 'INCOMING') AND amount IS NOT NULL
      ) l
      FULL JOIN (
        SELECT id, amount_kzt FROM accruals WHERE statement_id = ${statementId}::uuid
      ) a ON a.id = l.accrual_id
      WHERE a.id IS NULL OR l.amount IS NULL OR a.amount_kzt IS DISTINCT FROM l.amount`;
    return broken;
  }
}
