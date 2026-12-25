import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../../access/policy';
import { DomainError } from '../../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../../platform/http/page';
import { BusinessCalendar } from '../../../../platform/time/business-calendar';
import {
  firstDayOfMonth,
  type BusinessDate,
} from '../../../../platform/time/business-date';
import {
  payReport,
  sortPay,
  type PayFilter,
  type PayRow,
  type PaySort,
  type RecipientKind,
  type ReportDirection,
} from '../../domain/consolidated-report';
import { assertVersion, reportOptions } from '../adwave-report-meta';
import { EmployeeHomes } from '../payroll-statement/employee-homes';
import { ProjectEconomicsSources } from '../project-economics.service';
import {
  assertComplete,
  consolidatedHead,
  sourceView,
} from './consolidated-meta';
import { PaySources, type LoadedPay } from './pay-sources';
import {
  accrualsRight,
  REPORT_SNAPSHOT,
  ReportDirections,
} from './report-directions';

export interface ConsolidatedAccrualsQuery extends PayFilter {
  readonly directionId?: string;
  /** Любой день расчётного месяца; по умолчанию — текущий */
  readonly month?: BusinessDate;
}
export interface ConsolidatedAccrualsOrder {
  readonly sort: PaySort;
  readonly order: 'asc' | 'desc';
}
type Versioned = { readonly version: string };
interface LoadedDirection {
  readonly direction: ReportDirection;
  /** null — источник не ответил */
  readonly source: LoadedPay | null;
}

/**
 * Сводные начисления месяца (ТЗ 4.1 §5): сотрудник — одна строка, общий оклад — один раз по
 * действующей привязке. Конфликт оклада отчёт показывает, а не разрешает.
 */
@Injectable()
export class ConsolidatedAccruals {
  constructor(
    private readonly directions: ReportDirections,
    private readonly sources: PaySources,
    private readonly homes: EmployeeHomes,
    private readonly periods: ProjectEconomicsSources,
    private readonly calendar: BusinessCalendar,
  ) {}

  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async summary(access: AccessContext, query: ConsolidatedAccrualsQuery) {
    return (await this.load(access, query)).head;
  }

  /** Сотрудники и партнёры — отдельные списки одной версии. */
  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async rows(
    access: AccessContext,
    query: ConsolidatedAccrualsQuery &
      ConsolidatedAccrualsOrder &
      Versioned & { readonly group: RecipientKind },
    page: PageRequest,
  ) {
    const { report } = await this.current(access, query);
    const rows = report.rows.filter((r) => r.recipientType === query.group);
    const { skip, take } = pageWindow(page);
    return toPage(
      sortPay(rows, query.sort, query.order).slice(skip, skip + take),
      rows.length,
      page,
    );
  }

  /** Из чего сложилась строка получателя: части со ссылками на ведомость и начисление. */
  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async recipient(
    access: AccessContext,
    query: ConsolidatedAccrualsQuery &
      Versioned & { readonly group: RecipientKind },
    employeeId: string,
  ) {
    const report = await this.current(access, query);
    const row = report.report.rows.find(
      (r) => r.employeeId === employeeId && r.recipientType === query.group,
    );
    if (!row) throw new DomainError('NOT_FOUND');
    return {
      ...row,
      ...this.lines(access, report.loaded, row, query.projectId),
    };
  }

  @Transactional<TransactionalAdapterPrisma>(REPORT_SNAPSHOT)
  async exportData(
    access: AccessContext,
    query: ConsolidatedAccrualsQuery & ConsolidatedAccrualsOrder & Versioned,
  ) {
    const report = await this.current(access, query);
    const { head } = report;
    if (!head.unavailable && !head.canExport)
      throw new DomainError('FORBIDDEN');
    assertComplete(head);
    const rows = sortPay(report.report.rows, query.sort, query.order);
    return {
      head,
      rows,
      details: rows.flatMap((row) =>
        this.lines(access, report.loaded, row, query.projectId).lines.map(
          (line) => ({
            row,
            line,
          }),
        ),
      ),
    };
  }

  private lines(
    access: AccessContext,
    loaded: readonly LoadedDirection[],
    row: PayRow,
    projectId: string | undefined,
  ) {
    const own = loaded.filter((l) =>
      row.directions.some((d) => d.directionId === l.direction.id),
    );
    const open = own.filter(({ direction }) =>
      access.allows(P.ACCRUAL_BASIS_READ, direction.id, {}),
    );
    return {
      /** false — основания хотя бы одного направления закрыты для читателя */
      detailed: open.length === own.length,
      lines: open.flatMap(({ source }) =>
        (source?.source.lines ?? []).filter(
          (l) =>
            l.employeeId === row.employeeId &&
            l.recipientType === row.recipientType &&
            (!projectId || l.projectId === projectId),
        ),
      ),
    };
  }

  private async current(
    access: AccessContext,
    query: ConsolidatedAccrualsQuery & Versioned,
  ) {
    const report = await this.load(access, query);
    assertVersion(query.version, report.head.version);
    return report;
  }

  private async load(access: AccessContext, query: ConsolidatedAccrualsQuery) {
    const directions = await this.directions.readable(
      access,
      accrualsRight,
      query.directionId,
    );
    const month = firstDayOfMonth(query.month ?? this.calendar.today());
    const filter: PayFilter = {
      employeeId: query.employeeId,
      projectId: query.projectId,
      recipientType: query.recipientType,
      status: query.status,
    };
    const loaded: LoadedDirection[] = [];
    for (const direction of directions)
      loaded.push({
        direction,
        source: await this.directions.attempt(direction, () =>
          this.sources.load(access, direction, month),
        ),
      });
    const available = loaded.flatMap((l) => l.source ?? []);
    const lines = available.flatMap((s) => s.source.lines);
    const ids = [...new Set(lines.map((l) => l.employeeId))];
    const [current, choices] = await Promise.all([
      this.periods.employeeNames(ids),
      this.homes.choices(ids),
    ]);
    const names = new Map([
      ...available.flatMap((s) => [...s.names]),
      // Действующее имя важнее записанного: обезличивание действует и здесь
      ...current,
    ]);
    const memberships = new Map(
      [...choices].map(([id, c]) => [
        id,
        new Set(c.memberships.map((m) => m.directionId)),
      ]),
    );
    const report = payReport(
      {
        sources: available.map((s) => s.source),
        names,
        memberships,
        partial: available.length < loaded.length,
      },
      filter,
    );
    const heads = loaded.map(({ direction, source }) => ({
      direction,
      head: source?.head ?? null,
    }));
    const meta = consolidatedHead(access, heads, {
      kind: 'CONSOLIDATED_ACCRUALS',
      month,
      filter,
      rows: report.rows,
    });
    const both = heads.length > 1 && !meta.unavailable;
    const group = ({ total, directions: own }: typeof report.employees) => ({
      total: both ? total : null,
      directions: own,
    });
    return {
      loaded,
      report,
      head: {
        ...meta,
        month,
        available: ids.length,
        byProject: filter.projectId !== undefined,
        directions: heads.map((h) => ({
          ...sourceView(h),
          statement: h.head?.statement ?? null,
          runVersion: h.head?.runVersion ?? null,
        })),
        statementMissing: report.statementMissing,
        preliminary: report.preliminary,
        conflicts: report.rows.filter((r) =>
          r.conflicts.some((c) => c !== 'STATEMENT_MISSING'),
        ).length,
        employees: group(report.employees),
        partners: group(report.partners),
        recipients: reportOptions(
          ids.map((id) => ({ id, name: names.get(id) ?? '' })),
        ),
        projects: reportOptions(
          lines.flatMap((l) =>
            l.projectId && l.projectName
              ? [{ id: l.projectId, name: l.projectName }]
              : [],
          ),
        ),
      },
    };
  }
}
