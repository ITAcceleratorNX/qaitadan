import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  businessDateToUtc,
  utcToBusinessDate as day,
} from '../../../../platform/time/business-date';
import {
  type NewRevision,
  type StatementEvent,
  type StatementHead,
  StatementStore,
} from '../../application/payroll-statement/statement-store';

const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;

@Injectable()
export class PrismaStatementStore extends StatementStore {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {
    super();
  }

  async lock(
    directionId: string,
    month: string,
  ): Promise<StatementHead | null> {
    const db = this.txHost.tx;
    const [locked] = await db.$queryRaw<{ id: string }[]>`
      SELECT id FROM payroll_statements
      WHERE direction_id = ${directionId}::uuid
        AND month = ${businessDateToUtc(month)}::date
      FOR UPDATE`;
    return locked ? this.head(locked.id) : null;
  }

  async lockOnReview(directionId: string) {
    const rows = await this.txHost.tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM payroll_statements
      WHERE direction_id = ${directionId}::uuid AND status = 'ON_REVIEW'
      ORDER BY month FOR UPDATE`;
    const heads: StatementHead[] = [];
    for (const { id } of rows) heads.push(await this.head(id));
    return heads;
  }

  private async head(id: string): Promise<StatementHead> {
    const db = this.txHost.tx;
    const row = await db.payrollStatement.findUniqueOrThrow({ where: { id } });
    const { runId, contentHash } =
      await db.payrollStatementVersion.findUniqueOrThrow({
        where: {
          statementId_revision: { statementId: row.id, revision: row.revision },
        },
        select: { runId: true, contentHash: true },
      });
    return {
      id: row.id,
      directionId: row.directionId,
      month: day(row.month),
      status: row.status,
      revision: row.revision,
      version: row.version,
      runId,
      contentHash,
    };
  }

  async addRevision(input: NewRevision) {
    const { statement, directionId, month, content, actorId, at } = input;
    const db = this.txHost.tx;
    const { id, revision } = await (statement
      ? db.payrollStatement.update({
          where: { id: statement.id },
          data: { revision: { increment: 1 }, version: { increment: 1 } },
        })
      : db.payrollStatement.create({
          data: { directionId, month: businessDateToUtc(month) },
        }));
    await db.payrollStatementVersion.create({
      data: {
        statementId: id,
        revision,
        runId: content.run.id,
        contentHash: content.hash,
        totals: json(content.totals),
        createdById: actorId,
        createdAt: at,
      },
    });
    await db.payrollStatementLine.createMany({
      data: content.lines.map(
        ({ key, hash, workMonth, gaps, details, ...line }) => ({
          ...line,
          statementId: id,
          revision,
          lineKey: key,
          lineHash: hash,
          workMonth: businessDateToUtc(workMonth),
          gaps: [...gaps],
          details: json(details),
        }),
      ),
    });
    return { id, revision };
  }

  async changeStatus(
    id: string,
    { to, actorId, at }: Parameters<StatementStore['changeStatus']>[1],
  ) {
    await this.txHost.tx.payrollStatement.update({
      where: { id },
      data: {
        status: to,
        version: { increment: 1 },
        ...(to === 'APPROVED' && { approvedById: actorId, approvedAt: at }),
        ...(to === 'CLOSED' && { closedById: actorId, closedAt: at }),
      },
    });
  }

  /** Строку могли утвердить раньше ведомости: её автор и время остаются прежними. */
  approveAccruals(
    statementId: string,
    accrualIds: readonly string[],
    { actorId, at }: Parameters<StatementStore['approveAccruals']>[2],
  ) {
    return this.txHost.tx.$queryRaw<{ id: string; from: string }[]>`
      WITH own AS (
        SELECT id, status FROM accruals
        WHERE id = ANY(${[...accrualIds]}::uuid[]) AND statement_id IS NULL
          AND status IN ('DRAFT', 'APPROVED')
        ORDER BY id FOR UPDATE
      )
      UPDATE accruals a SET
        status = 'APPROVED', statement_id = ${statementId}::uuid,
        approved_by_id = COALESCE(a.approved_by_id, ${actorId}::uuid),
        approved_at = COALESCE(a.approved_at, ${at}),
        basis_confirmed_by_id = CASE WHEN a.kind = 'PROJECT_RATE'
          THEN COALESCE(a.basis_confirmed_by_id, ${actorId}::uuid) ELSE a.basis_confirmed_by_id END,
        basis_confirmed_at = CASE WHEN a.kind = 'PROJECT_RATE'
          THEN COALESCE(a.basis_confirmed_at, ${at}) ELSE a.basis_confirmed_at END,
        version = a.version + 1, updated_at = ${at}
      FROM own WHERE a.id = own.id
      RETURNING a.id, own.status::text AS "from"`;
  }

  async addEvent({ from, to, at, ...event }: StatementEvent) {
    await this.txHost.tx.payrollStatementEvent.create({
      data: { ...event, fromStatus: from, toStatus: to, createdAt: at },
    });
  }
}
