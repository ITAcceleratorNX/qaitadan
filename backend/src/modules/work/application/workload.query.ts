import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import type { PageRequest } from '../../../platform/http/page';
import { MoneyDecimal } from '../../../platform/money/money';
import { Clock } from '../../../platform/time/clock';
import {
  type BusinessDate,
  businessDateToUtc,
  toBusinessDate,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import { WorkloadStaff } from '../../directory';
import { type AssignmentReadiness, PayrollReadiness } from '../../finance';
import { ProjectWorkFacade } from '../../projects';
import { completion, normStatus, worstStatus } from '../domain/workload-policy';

export interface WorkloadFilter extends PageRequest {
  readonly directionId?: string;
  readonly q?: string;
  readonly date?: BusinessDate;
  /** Только те, у кого оплата участия не готова к расчёту. */
  readonly needsClarification?: boolean;
}
type Load = Awaited<ReturnType<ProjectWorkFacade['employeeLoad']>>;

/**
 * Загрузка сотрудников (ADR-28 D5): read-модель на бизнес-дату без хранения. Проекты —
 * действующие подтверждённые назначения, объёмы — позиции текущего периода, нормативы —
 * применимые версии по специализации. Ставок, сумм и маржи здесь нет.
 */
@Injectable()
export class WorkloadQuery {
  constructor(
    private readonly staff: WorkloadStaff,
    private readonly projects: ProjectWorkFacade,
    private readonly readiness: PayrollReadiness,
    private readonly clock: Clock,
  ) {}
  async summary(access: AccessContext, filter: WorkloadFilter) {
    const date = this.date(access, filter.date);
    const page = await this.staff.list(access, {
      ...filter,
      ...(filter.needsClarification && {
        employeeIds: await this.unclear(filter.directionId, date),
      }),
    });
    const readiness = await this.readiness.find({
      during: { from: date, to: date },
      directionId: filter.directionId,
      employeeIds: page.items.map((e) => e.id),
    });
    const load = await this.projects.employeeLoad(
      page.items.map((e) => e.id),
      businessDateToUtc(date),
    );
    const items = await Promise.all(
      page.items.map(async (employee) => {
        const own = this.of(load, employee.id);
        const norms = await this.projectNorms(access, employee.id, own, date);
        return {
          employeeId: employee.id,
          fullName: employee.fullName,
          activeProjects: new Set(own.assignments.map((a) => a.projectId)).size,
          norms,
          status: worstStatus(norms.map((n) => n.status)),
          payrollReadiness: worstReadiness(
            readiness.filter((row) => row.employeeId === employee.id),
          ),
        };
      }),
    );
    return { ...page, items };
  }
  async employee(access: AccessContext, employeeId: string, at?: BusinessDate) {
    const date = this.date(access, at);
    const page = await this.staff.list(access, {
      employeeId,
      page: 1,
      limit: 1,
    });
    const employee = page.items[0];
    if (!employee) throw new DomainError('NOT_FOUND');
    const own = this.of(
      await this.projects.employeeLoad([employeeId], businessDateToUtc(date)),
      employeeId,
    );
    const projectNorms = await this.projectNorms(access, employeeId, own, date);
    const unitNorms = await this.unitNorms(access, employeeId, own, date);
    const projects = this.projectsOf(own);
    const readiness = await this.readiness.find({
      during: { from: date, to: date },
      employeeIds: [employeeId],
    });
    // Проекты сотрудника видны по праву на загрузку, но открыть можно не каждый
    const linkable = await this.projects.linkable(
      access,
      projects.map((p) => p.projectId),
    );
    return {
      employeeId,
      fullName: employee.fullName,
      date,
      activeProjects: new Set(own.assignments.map((a) => a.projectId)).size,
      projects: projects.map((p) => ({
        ...p,
        linked: linkable.has(p.projectId),
        payrollReadiness: worstReadiness(
          readiness.filter((row) => row.projectId === p.projectId),
        ),
      })),
      units: unitNorms,
      norms: projectNorms,
      status: worstStatus([
        ...projectNorms.map((n) => n.status),
        ...unitNorms.map((n) => n.status),
      ]),
    };
  }
  /** Условия и суммы не раскрываются: отбор только по самой неполноте. */
  private async unclear(directionId: string | undefined, date: BusinessDate) {
    const rows = await this.readiness.find({
      directionId,
      during: { from: date, to: date },
    });
    return rows
      .filter((row) => row.readiness === 'NEEDS_CLARIFICATION')
      .map((row) => row.employeeId);
  }
  private date(access: AccessContext, date?: BusinessDate): BusinessDate {
    return date ?? access.businessDate ?? toBusinessDate(this.clock.now());
  }
  private of(load: Load, employeeId: string) {
    const assignments = load.assignments.filter(
      (a) => a.employeeId === employeeId,
    );
    const ids = new Set(assignments.map((a) => a.assignmentId));
    return {
      assignments,
      items: load.items.filter((i) => ids.has(i.assignmentId)),
    };
  }
  private projectsOf(own: ReturnType<WorkloadQuery['of']>) {
    const projects = new Map<
      string,
      {
        projectId: string;
        projectName: string;
        directionId: string;
        roles: string[];
        period: { id: string; startsOn: string; endsOn: string } | null;
        items: unknown[];
      }
    >();
    for (const a of own.assignments) {
      const project = projects.get(a.projectId) ?? {
        projectId: a.projectId,
        projectName: a.projectName,
        directionId: a.directionId,
        roles: [],
        period:
          a.periodId && a.startsOn && a.endsOn
            ? {
                id: a.periodId,
                startsOn: utcToBusinessDate(a.startsOn),
                endsOn: utcToBusinessDate(a.endsOn),
              }
            : null,
        items: [],
      };
      project.roles.push(a.roleName);
      project.items.push(
        ...own.items
          .filter((i) => i.assignmentId === a.assignmentId)
          .map((i) => ({
            assignmentId: i.assignmentId,
            scopeItemId: i.scopeItemId,
            itemName: i.itemName,
            workUnitId: i.workUnitId,
            contractPlan: i.contractPlan,
            allocated: i.allocated,
            accepted: i.accepted,
            reserved: i.reserved,
            executionRemainder: i.executionRemainder,
            completionPercent: i.completionPercent,
          })),
      );
      projects.set(a.projectId, project);
    }
    return [...projects.values()];
  }
  /** «Проектов одновременно» по специализации и направлению назначений. */
  private async projectNorms(
    access: AccessContext,
    employeeId: string,
    own: ReturnType<WorkloadQuery['of']>,
    date: BusinessDate,
  ) {
    const groups = new Map<
      string,
      { specializationId: string; directionId: string; projects: Set<string> }
    >();
    for (const a of own.assignments) {
      if (!a.specializationId) continue;
      const key = `${a.specializationId}:${a.directionId}`;
      const group = groups.get(key) ?? {
        specializationId: a.specializationId,
        directionId: a.directionId,
        projects: new Set<string>(),
      };
      group.projects.add(a.projectId);
      groups.set(key, group);
    }
    return Promise.all(
      [...groups.values()].map(async (g) => {
        const norm = await this.staff.norm(access, {
          employeeId,
          specializationId: g.specializationId,
          directionId: g.directionId,
          metric: 'MAX_ACTIVE_PROJECTS',
          date,
        });
        const actual = String(g.projects.size);
        return {
          metric: 'MAX_ACTIVE_PROJECTS' as const,
          specializationId: g.specializationId,
          directionId: g.directionId,
          workUnitId: null,
          actual,
          norm,
          status: normStatus(actual, norm),
        };
      }),
    );
  }
  /**
   * По каждой единице отдельно: персональный план, принято и процент. Норматив
   * «единиц в месяц» сравнивается с планом той же единицы; нулевой план — «Не применимо».
   */
  private async unitNorms(
    access: AccessContext,
    employeeId: string,
    own: ReturnType<WorkloadQuery['of']>,
    date: BusinessDate,
  ) {
    const byAssignment = new Map(
      own.assignments.map((a) => [a.assignmentId, a]),
    );
    const groups = new Map<
      string,
      {
        workUnitId: string;
        specializationId: string | null;
        directionId: string;
        planned: InstanceType<typeof MoneyDecimal>;
        accepted: InstanceType<typeof MoneyDecimal>;
      }
    >();
    for (const item of own.items) {
      const a = byAssignment.get(item.assignmentId);
      if (!a || !item.workUnitId) continue;
      const key = `${item.workUnitId}:${a.specializationId ?? ''}:${a.directionId}`;
      const group = groups.get(key) ?? {
        workUnitId: item.workUnitId,
        specializationId: a.specializationId,
        directionId: a.directionId,
        planned: new MoneyDecimal(0),
        accepted: new MoneyDecimal(0),
      };
      group.planned = group.planned.add(item.allocated ?? 0);
      group.accepted = group.accepted.add(item.accepted);
      groups.set(key, group);
    }
    return Promise.all(
      [...groups.values()].map(async (g) => {
        const norm = g.specializationId
          ? await this.staff.norm(access, {
              employeeId,
              specializationId: g.specializationId,
              directionId: g.directionId,
              metric: 'UNITS_PER_MONTH',
              workUnitId: g.workUnitId,
              date,
            })
          : null;
        const planned = g.planned.toString();
        return {
          metric: 'UNITS_PER_MONTH' as const,
          specializationId: g.specializationId,
          directionId: g.directionId,
          workUnitId: g.workUnitId,
          planned,
          accepted: g.accepted.toString(),
          completionPercent: completion(g.accepted.toString(), planned),
          norm,
          status: normStatus(g.planned.gt(0) ? planned : null, norm),
        };
      }),
    );
  }
}

/** Пропуск хотя бы в одном участии важнее готовности; null — участий Production нет. */
function worstReadiness(rows: readonly AssignmentReadiness[]) {
  const has = (code: AssignmentReadiness['readiness']) =>
    rows.some(({ readiness }) => readiness === code);
  if (!rows.length) return null;
  if (has('NEEDS_CLARIFICATION')) return 'NEEDS_CLARIFICATION';
  return has('READY') ? 'READY' : 'NOT_APPLICABLE';
}
