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
    if (!locked) return null;
    const row = await db.payrollStatement.findUniqueOrThrow({
      where: { id: locked.id },
    });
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

  async addEvent({ from, to, at, ...event }: StatementEvent) {
    await this.txHost.tx.payrollStatementEvent.create({
      data: { ...event, fromStatus: from, toStatus: to, createdAt: at },
    });
  }
}
