import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { ProjectDirectory } from '../../directory';
import {
  type AssignmentReadiness,
  PaymentTermPins,
  PayrollReadiness,
  type PinnedPaymentTerm,
  volumePercent,
} from '../../finance';
import { ProjectRepository } from './project.repository';
import type {
  AssignmentRecord,
  ProjectFilter,
  ProjectRecord,
} from './project.types';
import { TaskVolumeReader } from './task-volume.reader';
import { volumeBalance } from '../domain/volume-balance';
import { Clock } from '../../../platform/time/clock';
import { DomainError } from '../../../platform/errors/domain-error';
import {
  businessDateToUtc,
  toBusinessDate,
} from '../../../platform/time/business-date';
@Injectable()
export class ProjectQueries {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly terms: PaymentTermPins,
    private readonly readiness: PayrollReadiness,
    private readonly directory: ProjectDirectory,
    private readonly taskVolumes: TaskVolumeReader,
    private readonly clock: Clock,
  ) {}
  /** Кого опер. директор может выбрать ответственным: проверка та же, что при сохранении. */
  async responsibleCandidates(access: AccessContext, id: string) {
    const project = await this.projects.get(access, id, P.PROJECT_WRITE);
    return this.directory.responsibleCandidates(
      project.directionId,
      project.rules.ownerRoleCode,
    );
  }
  /**
   * Команда проекта. Условия оплаты добавляются только при compensation.read во всём
   * направлении проекта (ADR-27 D5): без права ставки нет ни в ответе, ни в кэше клиента.
   * Готовность к расчёту — за выбранный договорный период, без него — за последний.
   */
  async team(
    access: AccessContext,
    projectId: string,
    page: PageRequest,
    periodId?: string,
  ) {
    const project = await this.teamProject(access, projectId);
    const rows = await this.projects.assignments(access, projectId, null, page);
    const terms: ReadonlyMap<string, PinnedPaymentTerm> | null = access.allows(
      P.COMPENSATION_READ,
      project.directionId,
      {},
    )
      ? await this.terms.summaries(
          rows.items.flatMap((row) =>
            row.termSegments.flatMap(
              ({ paymentTermId }) => paymentTermId ?? [],
            ),
          ),
        )
      : null;
    const readiness = await this.payroll(
      project,
      rows.items,
      periodId ?? project.latestPeriod?.id,
    );
    return { ...rows, terms, readiness, today: this.today(access) };
  }
  /** Только строки, которые читатель уже видит в команде. */
  private async payroll(
    project: ProjectRecord,
    rows: readonly AssignmentRecord[],
    periodId: string | undefined,
  ): Promise<ReadonlyMap<string, AssignmentReadiness>> {
    if (!periodId || !rows.length || project.rules.adwavePay) return new Map();
    const found = await this.readiness.find({
      projectId: project.id,
      periodId,
      assignmentIds: rows.map(({ id }) => id),
    });
    return new Map(found.map((row) => [row.assignmentId, row]));
  }
  /**
   * Проект, команду которого читатель видит: по team.read (все или свой проект) или, в
   * области «своя команда» (TEAM), — проект, который он видит сам, в том числе переданный
   * тимлидам «для взятия». Строки при этом ограничивает та же область: тимлид видит только
   * назначения своих сотрудников.
   */
  private async teamProject(access: AccessContext, projectId: string) {
    try {
      return await this.projects.get(access, projectId, P.TEAM_READ);
    } catch (error) {
      if (!(error instanceof DomainError && error.code === 'NOT_FOUND'))
        throw error;
      const project = await this.projects.get(
        access,
        projectId,
        P.PROJECT_LINK_READ,
      );
      if (!access.allows(P.TEAM_READ, project.directionId, { TEAM: true }))
        throw error;
      return project;
    }
  }
  private today(access: AccessContext) {
    return access.businessDate ?? toBusinessDate(this.clock.now());
  }
  /** Варианты фильтра «Ответственный» реестра: только из видимых проектов. */
  responsibles(access: AccessContext) {
    return this.projects.responsibles(access);
  }
  list(access: AccessContext, filter: ProjectFilter) {
    return this.projects.list(access, filter);
  }
  get(access: AccessContext, id: string) {
    return this.projects.get(access, id, P.PROJECT_LINK_READ);
  }
  periods(access: AccessContext, id: string, page: PageRequest) {
    return this.projects.periods(access, id, page);
  }
  async period(access: AccessContext, id: string) {
    const period = await this.projects.period(access, id, P.PROJECT_SCOPE_READ);
    return {
      period,
      project: await this.projects.get(
        access,
        period.projectId,
        P.PROJECT_SCOPE_READ,
      ),
    };
  }
  /**
   * Объёмы позиций периода по назначениям (ADR-28 D2): план, принято, в работе, остатки.
   * `employeeId` ограничивает строками своего назначения.
   */
  async volumes(
    access: AccessContext,
    projectId: string,
    periodId: string | null,
    employeeId: string | null,
  ) {
    const day = businessDateToUtc(this.today(access));
    const rows = await this.taskVolumes.allocations(
      projectId,
      periodId,
      employeeId,
      day,
    );
    return rows.map((row) => ({
      scopeItemId: row.scopeItemId,
      itemName: row.itemName,
      workUnitId: row.workUnitId,
      assignmentId: row.assignmentId,
      employeeId: row.employeeId,
      employeeName: row.employeeName,
      active: row.active,
      ...volumeBalance(row),
      sharePercent: volumePercent(row.allocated, row.contractPlan),
    }));
  }
  scopeItems(
    access: AccessContext,
    id: string,
    page: PageRequest,
    periodId?: string,
  ) {
    return this.projects.scopeItems(access, id, page, periodId);
  }
  assignments(
    access: AccessContext,
    projectId: string | null,
    dealId: string | null,
    page: PageRequest,
  ) {
    return this.projects.assignments(access, projectId, dealId, page);
  }
}
