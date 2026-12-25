import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import { type PageRequest, toPage } from '../../../../platform/http/page';
import { utcToBusinessDate } from '../../../../platform/time/business-date';
import {
  type ComparedLine,
  type LineChange,
  statementChanges,
} from '../../domain/payroll-statement';
import { lineBasis } from '../../domain/production-payroll';
import type { RecipientType } from '../production-payroll/payroll-registry';
import {
  linksFor,
  lineLinks,
} from '../production-payroll/payroll-registry-query';
import { accessibleStatement } from './statement-access';
import { StatementContents } from './statement-content';
import {
  type StatementFilter,
  type StatementGroup,
  StatementRegistry,
  type StatementVersionRef,
} from './statement-registry';

/** С чем сравнить версию: с прежней или с действующим расчётом. */
export const CHANGE_BASES = ['PREVIOUS', 'RUN'] as const;
export type ChangeBase = (typeof CHANGE_BASES)[number];

export interface VersionQuery {
  /** По умолчанию — действующая версия. */
  readonly revision?: number;
}
type FilterQuery = StatementFilter & VersionQuery;

const noTotals = (recipientType: RecipientType): StatementGroup => ({
  recipientType,
  recipientCount: 0,
  salary: '0.00',
  projectRate: '0.00',
  pieces: '0.00',
  commission: '0.00',
  adjustments: '0.00',
  accrued: '0.00',
  incoming: '0.00',
  payable: '0.00',
  future: '0.00',
  issueCount: 0,
  awaitingCount: 0,
  separateCount: 0,
});

/**
 * Строки сохранённой версии (ТЗ 3.3 §5). Фильтры меняют только список и итоги выборки: итоги
 * всей ведомости приходят вместе с её статусом.
 */
@Injectable()
export class StatementLinesQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly registry: StatementRegistry,
    private readonly contents: StatementContents,
  ) {}

  async recipients(
    access: AccessContext,
    id: string,
    { page, limit, revision, ...filter }: FilterQuery & PageRequest,
  ) {
    const { version } = await this.version(
      access,
      P.ACCRUAL_READ,
      id,
      revision,
    );
    return this.registry.recipients(version, filter, { page, limit });
  }

  async totals(
    access: AccessContext,
    id: string,
    { revision, ...filter }: FilterQuery,
  ) {
    const { version } = await this.version(
      access,
      P.ACCRUAL_READ,
      id,
      revision,
    );
    const groups = await this.registry.totals(version, filter);
    const group = (type: RecipientType) =>
      groups.find(({ recipientType }) => recipientType === type) ??
      noTotals(type);
    return { employees: group('EMPLOYEE'), partners: group('PARTNER') };
  }

  async options(access: AccessContext, id: string, { revision }: VersionQuery) {
    const { version } = await this.version(
      access,
      P.ACCRUAL_READ,
      id,
      revision,
    );
    return this.registry.options(version);
  }

  async lines(
    access: AccessContext,
    id: string,
    { page, limit, revision, ...filter }: FilterQuery & PageRequest,
  ) {
    const { version, directionId } = await this.version(
      access,
      P.ACCRUAL_BASIS_READ,
      id,
      revision,
    );
    const found = await this.registry.lines(version, filter, { page, limit });
    const links = linksFor(access, directionId);
    return {
      ...found,
      items: found.items.map(({ details, ...line }) => ({
        ...line,
        basis: lineBasis(line.kind, details),
        links: lineLinks(line, links),
      })),
    };
  }

  /** Построчная разница: с прежней версией или с тем, что даст обновление. */
  async changes(
    access: AccessContext,
    id: string,
    {
      revision,
      against,
      ...page
    }: VersionQuery & PageRequest & { readonly against: ChangeBase },
  ) {
    const { version, directionId, month } = await this.version(
      access,
      P.ACCRUAL_BASIS_READ,
      id,
      revision,
    );
    const own = await this.registry.compared(version);
    const changes =
      against === 'RUN'
        ? statementChanges(
            own,
            (await this.contents.build(directionId, month))?.lines ?? own,
          )
        : version.revision > 1
          ? statementChanges(
              await this.registry.compared({
                ...version,
                revision: version.revision - 1,
              }),
              own,
            )
          : [];
    const start = (page.page - 1) * page.limit;
    return toPage(
      await this.named(changes.slice(start, start + page.limit)),
      changes.length,
      page,
    );
  }

  private async named(changes: readonly LineChange[]) {
    const lines = changes.flatMap(({ before, after }) => after ?? before ?? []);
    const { recipients, projects } = await this.registry.names({
      employees: lines.map(({ employeeId }) => employeeId),
      projects: lines.flatMap(({ projectId }) => projectId ?? []),
    });
    const side = (line: ComparedLine | null) =>
      line && {
        section: line.section,
        state: line.state,
        amount: line.amount,
        gaps: line.gaps,
      };
    return changes.flatMap(({ key, before, after, difference }) => {
      const line = after ?? before;
      const recipient = line && recipients.get(line.employeeId);
      if (!line || !recipient) return [];
      return [
        {
          key,
          kind: line.kind,
          workMonth: line.workMonth,
          recipient,
          project: projects.get(line.projectId ?? '') ?? null,
          before: side(before),
          after: side(after),
          difference,
        },
      ];
    });
  }

  private async version(
    access: AccessContext,
    permission: Permission,
    id: string,
    revision?: number,
  ): Promise<{
    version: StatementVersionRef;
    directionId: string;
    month: string;
  }> {
    const row = await accessibleStatement(
      this.txHost.tx,
      access,
      permission,
      id,
    );
    if (revision && revision > row.revision) throw new DomainError('NOT_FOUND');
    return {
      version: { statementId: id, revision: revision ?? row.revision },
      directionId: row.directionId,
      month: utcToBusinessDate(row.month),
    };
  }
}
