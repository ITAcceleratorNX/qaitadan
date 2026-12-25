import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import { buildXlsx } from '../../../../platform/files/xlsx';
import type { Page, PageRequest } from '../../../../platform/http/page';
import { utcToBusinessDate } from '../../../../platform/time/business-date';
import { accessibleStatement } from './statement-access';
import { StatementClosing } from './statement-closing';
import type { VersionQuery } from './statement-lines-query';
import { StatementRegistry } from './statement-registry';
import {
  type StatementFile,
  statementFileName,
  statementSheets,
} from './statement-sheets';

const CHUNK = 1_000;

/**
 * Выгрузка версии в Excel (ТЗ 3.3 §6). Права проверяются при каждом скачивании: прямая ссылка на
 * файл ничего не открывает. В файле есть основания, поэтому одного права на выгрузку мало.
 */
@Injectable()
export class StatementExport {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly registry: StatementRegistry,
    private readonly closing: StatementClosing,
  ) {}

  async xlsx(access: AccessContext, id: string, { revision }: VersionQuery) {
    const db = this.txHost.tx;
    const row = await accessibleStatement(db, access, P.ACCRUAL_EXPORT, id);
    if (!access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {}))
      throw new DomainError('FORBIDDEN');
    const number = revision ?? row.revision;
    const version = await db.payrollStatementVersion.findUnique({
      where: { statementId_revision: { statementId: id, revision: number } },
      include: { run: { select: { versionNo: true } } },
    });
    if (!version) throw new DomainError('NOT_FOUND');
    const month = utcToBusinessDate(row.month);
    const ref = { statementId: id, revision: number };
    const [recipients, lines, carryovers] = await Promise.all([
      everything((page) => this.registry.recipients(ref, {}, page)),
      everything((page) => this.registry.lines(ref, {}, page)),
      this.closing.plan({ ...row, month, revision: number }),
    ]);
    const head: StatementFile['head'] = {
      directionName: row.direction.name,
      month,
      status: row.status,
      revision: number,
      isActiveRevision: number === row.revision,
      runVersionNo: version.run.versionNo,
      composedAt: version.createdAt,
      closedAt: row.closedAt,
    };
    return {
      content: buildXlsx(
        statementSheets({ head, recipients, lines, carryovers }),
      ),
      fileName: statementFileName(row.direction.code, head),
    };
  }
}

/** Версия не меняется, поэтому страницы можно читать по очереди. */
async function everything<T>(
  read: (page: PageRequest) => Promise<Page<T>>,
): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const { items: chunk, meta } = await read({ page, limit: CHUNK });
    items.push(...chunk);
    if (!chunk.length || items.length >= meta.total) return items;
  }
}
