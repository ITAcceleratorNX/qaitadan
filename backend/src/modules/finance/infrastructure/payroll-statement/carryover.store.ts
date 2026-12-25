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
  StatementStatus,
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
      employeeId: row.employeeId,
      projectId: row.projectId,
      workMonth: day(row.workMonth),
      // Сумма будущей части есть всегда: ck_payroll_statement_lines_section
      amount: row.amount?.toFixed(2) ?? '0.00',
      details: row.details as unknown as BreakdownDetails,
    }));
  }

  async recorded(keys: readonly string[]) {
    const rows = await this.txHost.tx.payrollCarryover.findMany({
      where: { lineKey: { in: [...keys] } },
      select: { lineKey: true, amount: true, isAmountFixed: true },
    });
    return new Map(
      rows.map(({ lineKey, amount, isAmountFixed }) => [
        lineKey,
        { amount: amount.toFixed(2), isAmountFixed },
      ]),
    );
  }

  async targets(
    directionId: string,
    parts: readonly Pick<FutureLine, 'key' | 'workMonth'>[],
  ) {
    const db = this.txHost.tx;
    const keys = parts.map(({ key }) => key);
    const statements = await db.payrollStatement.findMany({
      where: {
        directionId,
        month: {
          in: parts.map(({ workMonth }) => businessDateToUtc(workMonth)),
        },
      },
      select: { id: true, month: true, status: true },
    });
    const ids = statements.map(({ id }) => id);
    // Поправку могли снять, пока её месяц открыт: такая ничего не исправляет
    const [lines, corrections] = await Promise.all([
      db.$queryRaw<{ id: string; key: string; amount: string | null }[]>`
        SELECT l.statement_id AS id, l.line_key AS key, l.amount::text AS amount
        FROM payroll_statement_lines l
        JOIN payroll_statements s ON s.id = l.statement_id AND s.revision = l.revision
        WHERE s.id = ANY(${ids}::uuid[]) AND l.line_key = ANY(${keys}::text[])
          AND l.section IN ('CURRENT', 'INCOMING')`,
      db.$queryRaw<{ id: string; key: string; amount: string }[]>`
        SELECT c.statement_id AS id, c.line_key AS key, sum(c.amount)::text AS amount
        FROM payroll_statement_corrections c JOIN accruals a ON a.id = c.accrual_id
        WHERE c.statement_id = ANY(${ids}::uuid[]) AND c.line_key = ANY(${keys}::text[])
          AND a.status <> 'CANCELLED'
        GROUP BY c.statement_id, c.line_key`,
    ]);
    const amountOf = (
      rows: readonly { id: string; key: string; amount: string | null }[],
      id: string,
      key: string,
    ) => rows.find((row) => row.id === id && row.key === key)?.amount ?? null;
    const byMonth = new Map(statements.map((row) => [day(row.month), row]));
    return new Map(
      parts.flatMap(({ key, workMonth }): [string, CarryoverTarget][] => {
        const target = byMonth.get(workMonth);
        if (!target) return [];
        return [
          [
            key,
            {
              statementId: target.id,
              status: target.status satisfies StatementStatus,
              amount: amountOf(lines, target.id, key),
              corrected: amountOf(corrections, target.id, key) ?? '0.00',
            },
          ],
        ];
      }),
    );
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
