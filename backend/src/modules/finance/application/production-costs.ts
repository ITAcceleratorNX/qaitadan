import { Injectable } from '@nestjs/common';
import { Transactional } from '@nestjs-cls/transactional';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  pageWindow,
  toPage,
  type PageRequest,
} from '../../../platform/http/page';
import { MoneyDecimal } from '../../../platform/money/money';
import type {
  CostArticle,
  CostComponent,
  ProductionCostLine,
} from '../domain/production-economics';
import { assertVersion } from './adwave-report-meta';
import {
  ProductionEconomics,
  type ProductionView,
} from './production-economics';
import { ProductionEconomicsSources } from './production-economics-source';
import { ProjectEconomicsSources } from './project-economics.service';

export interface ProductionCostsFilter extends PageRequest {
  readonly article?: CostArticle;
  readonly component?: CostComponent;
  /** Версия карточки или строки отчёта; другая — конфликт */
  readonly version?: string;
}

/** Уже учтённые и показанные отдельно строки: сумма, вошедшая в расходы. */
const counted = (line: ProductionCostLine) =>
  line.exclusion === null ? line.amount : '0';

/**
 * Расшифровка затрат периода Production (ТЗ 3.4 §6, §8): месяцы работы видит читатель
 * экономики; роли, люди, ставки и база оклада — только с правом на основания начислений.
 */
@Injectable()
export class ProductionCostsBreakdown {
  constructor(
    private readonly periods: ProjectEconomicsSources,
    private readonly economics: ProductionEconomics,
    private readonly sources: ProductionEconomicsSources,
  ) {}

  @Transactional()
  async get(
    access: AccessContext,
    periodId: string,
    filter: ProductionCostsFilter,
  ) {
    const row = await this.periods.one(access, periodId);
    const view = (await this.economics.views([row])).get(periodId);
    if (!view) throw new DomainError('NOT_FOUND');
    if (filter.version) assertVersion(filter.version, view.version);
    const allowed = access.allows(P.ACCRUAL_BASIS_READ, row.directionId, {});
    const common = {
      projectPeriodId: periodId,
      projectId: row.projectId,
      version: view.version,
      detailed: allowed,
      byMonth: view.byMonth,
      lateAdjustments: view.late,
    };
    if (!allowed)
      return {
        ...common,
        roles: [],
        components: [],
        total: null,
        ...toPage([], 0, filter),
      };
    const lines = view.costs.lines.filter(
      (l) =>
        (!filter.article || l.article === filter.article) &&
        (!filter.component || l.component === filter.component),
    );
    // Начисления одного человека идут подряд; ID делает порядок страниц устойчивым
    const order = (l: ProductionCostLine) =>
      `${l.month}|${l.employeeId}|${l.component}|${l.accrualId}`;
    lines.sort((a, b) => (order(a) < order(b) ? -1 : 1));
    const { skip, take } = pageWindow(filter);
    const roleNames = await this.sources.roleNames([
      ...new Set(
        [...view.roles, ...view.costs.lines].flatMap((r) => r.roleId ?? []),
      ),
    ]);
    return {
      ...common,
      roles: view.roles.map((r) => ({
        ...r,
        roleName: roleNames.get(r.roleId ?? '') ?? null,
      })),
      components: componentTotals(view.costs.lines),
      // Сумма всей выборки, а не страницы
      total: lines
        .reduce((s, l) => s.plus(counted(l)), new MoneyDecimal(0))
        .toFixed(2),
      ...toPage(
        await this.present(view, lines.slice(skip, skip + take), roleNames),
        lines.length,
        filter,
      ),
    };
  }

  private async present(
    view: ProductionView,
    lines: readonly ProductionCostLine[],
    roleNames: ReadonlyMap<string, string>,
  ) {
    const names = await this.periods.employeeNames([
      ...new Set(lines.map((l) => l.employeeId)),
    ]);
    const details = await this.sources.details(lines.map((l) => l.accrualId));
    const statuses = await this.sources.monthStatuses([
      ...new Set(lines.map((l) => l.registeredMonth)),
    ]);
    const fixed = (value: string) => new MoneyDecimal(value).toFixed(2);
    return lines.map((l) => {
      const detail = details.get(l.accrualId);
      return {
        accrualId: l.accrualId,
        accrualVersion: l.version,
        article: l.article,
        component: l.component,
        employeeId: l.employeeId,
        employeeName: names.get(l.employeeId) ?? '',
        roleName: roleNames.get(l.roleId ?? '') ?? null,
        assignmentId: l.assignmentId,
        taskId: detail?.taskId ?? null,
        quantity: detail?.quantity ?? null,
        unitRate: detail?.unitRate ?? null,
        comment: detail?.comment ?? null,
        month: l.month,
        registeredMonth: l.registeredMonth,
        registeredAt: l.registeredAt,
        // Месяц, где строка подтверждена или закрыта: до 3.3 — расчётный месяц начислений
        monthStatus: statuses.get(l.registeredMonth) ?? null,
        adjustsAccrualId: l.adjustsAccrualId,
        amount: fixed(l.amount),
        sourceAmount: fixed(l.sourceAmount),
        marginEffect: new MoneyDecimal(counted(l)).neg().plus(0).toFixed(2),
        confirmed: l.confirmed,
        exclusion: l.exclusion,
        salary:
          l.component === 'SALARY'
            ? {
                amount: fixed(l.sourceAmount),
                plannedProjects: l.plannedProjects,
              }
            : null,
      };
    });
  }
}

/** Доли окладов, проектные и сдельные суммы, поправки — подтверждённые и предварительные. */
function componentTotals(lines: readonly ProductionCostLine[]) {
  const groups = new Map<
    string,
    {
      article: CostArticle;
      component: CostComponent;
      lines: ProductionCostLine[];
    }
  >();
  for (const line of lines) {
    if (line.exclusion !== null) continue;
    const key = `${line.article}/${line.component}`;
    const group = groups.get(key) ?? {
      article: line.article,
      component: line.component,
      lines: [],
    };
    group.lines.push(line);
    groups.set(key, group);
  }
  const sum = (own: readonly ProductionCostLine[]) =>
    own.reduce((s, l) => s.plus(l.amount), new MoneyDecimal(0)).toFixed(2);
  return [...groups.values()].map(({ article, component, lines: own }) => ({
    article,
    component,
    count: own.length,
    confirmed: sum(own.filter((l) => l.confirmed)),
    preliminary: sum(own.filter((l) => !l.confirmed)),
    amount: sum(own),
  }));
}
