import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type AccessContext, P } from '../../../access/policy';
import { MoneyDecimal } from '../../../platform/money/money';
import type { Page, PageRequest } from '../../../platform/http/page';
import type { BusinessDate } from '../../../platform/time/business-date';
import {
  periodEconomics,
  type PeriodEconomics,
  type PeriodEconomicsSource,
  type SalaryShare,
} from '../domain/accruals/period-economics';

export interface ProjectEconomicsFilter extends PageRequest {
  readonly projectId?: string;
  readonly directionId?: string;
}

/** Договорный период и всё, что нужно его плану и расчётному факту. */
export interface EconomicsPeriodRow {
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly directionId: string;
  readonly seqNo: number;
  readonly source: PeriodEconomicsSource;
}

/** Чтение источников в области `project.finance.read` (ADR-29 D7–D8). */
export abstract class ProjectEconomicsSources {
  abstract page(
    access: AccessContext,
    filter: ProjectEconomicsFilter,
  ): Promise<Page<EconomicsPeriodRow>>;
  abstract one(
    access: AccessContext,
    projectPeriodId: string,
  ): Promise<EconomicsPeriodRow>;
  /** ФИО для разбивки ФОТ: экран показывает людей, а не id. */
  abstract employeeNames(
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}

export interface ProjectEconomicsView extends Omit<
  PeriodEconomics,
  'salaryShares'
> {
  readonly projectPeriodId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly directionId: string;
  readonly seqNo: number;
  readonly startsOn: BusinessDate;
  readonly endsOn: BusinessDate;
}

/** ФОТ периода по сотрудникам: ставки и оклады — только с правом на основания. */
export interface ProjectEconomicsDetailView extends ProjectEconomicsView {
  readonly fot?: readonly {
    readonly employeeId: string;
    readonly employeeName: string;
    readonly kind: string;
    readonly status: string;
    readonly count: number;
    readonly amountKzt: string;
  }[];
  readonly salaryShares?: readonly (SalaryShare & {
    readonly employeeName: string;
  })[];
}

function view(row: EconomicsPeriodRow) {
  const { salaryShares, ...economics } = periodEconomics(row.source);
  return {
    economics: {
      projectPeriodId: row.projectPeriodId,
      projectId: row.projectId,
      projectName: row.projectName,
      directionId: row.directionId,
      seqNo: row.seqNo,
      startsOn: row.source.startsOn,
      endsOn: row.source.endsOn,
      ...economics,
    },
    salaryShares,
  };
}

/** Строки ФОТ периода по сотруднику, виду и статусу: количество и сумма в тенге. */
function fotGroups(lines: PeriodEconomicsSource['lines']) {
  const groups = new Map<
    string,
    {
      employeeId: string;
      kind: string;
      status: string;
      count: number;
      sum: InstanceType<typeof MoneyDecimal>;
    }
  >();
  for (const line of lines) {
    const key = `${line.employeeId}:${line.kind}:${line.status}`;
    const group = groups.get(key) ?? {
      employeeId: line.employeeId,
      kind: line.kind,
      status: line.status,
      count: 0,
      sum: new MoneyDecimal(0),
    };
    group.count += 1;
    group.sum = group.sum.plus(line.amountKzt ?? 0);
    groups.set(key, group);
  }
  return [...groups.values()].map(({ sum, ...group }) => ({
    ...group,
    amountKzt: sum.toFixed(2),
  }));
}

/** Экономика проекта: план против расчётного факта по договорным периодам. */
@Injectable()
export class ProjectEconomicsService {
  constructor(private readonly sources: ProjectEconomicsSources) {}

  @Transactional()
  async list(
    access: AccessContext,
    filter: ProjectEconomicsFilter,
  ): Promise<Page<ProjectEconomicsView>> {
    const page = await this.sources.page(access, filter);
    return { ...page, items: page.items.map((row) => view(row).economics) };
  }

  @Transactional()
  async get(
    access: AccessContext,
    projectPeriodId: string,
  ): Promise<ProjectEconomicsDetailView> {
    const row = await this.sources.one(access, projectPeriodId);
    const { economics, salaryShares } = view(row);
    if (!access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {}))
      return economics;
    const groups = fotGroups(row.source.lines);
    const names = await this.sources.employeeNames([
      ...new Set([
        ...groups.map((group) => group.employeeId),
        ...salaryShares.map((share) => share.employeeId),
      ]),
    ]);
    const name = (id: string) => names.get(id) ?? '';
    return {
      ...economics,
      fot: groups.map((group) => ({
        ...group,
        employeeName: name(group.employeeId),
      })),
      salaryShares: salaryShares.map((share) => ({
        ...share,
        employeeName: name(share.employeeId),
      })),
    };
  }
}
