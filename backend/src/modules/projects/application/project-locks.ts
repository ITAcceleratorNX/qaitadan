import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import {
  AdwavePayrollChanges,
  type ChangeSource,
  PayrollChanges,
  type PayrollChangeSource,
} from '../../finance';
import { DocumentsFacade, type DocumentDeal } from '../../documents';
import { ProjectRepository } from './project.repository';
import type {
  ProjectRecord,
  PeriodRecord,
  AssignmentRecord,
} from './project.types';

/** Вид правки по праву действия: для журнала причин перерасчёта AdWave (ТЗ 2.5). */
const SOURCES: Partial<Record<Permission, ChangeSource['type']>> = {
  [P.PROJECT_QUALITY_WRITE]: 'QUALITY',
  [P.PROJECT_TEAM_WRITE]: 'TEAM',
  [P.PROJECT_PERIOD_WRITE]: 'PERIOD',
};
/** То же для очереди Production: выбор в команду меняет состав, остальное — сам проект. */
const PAYROLL_SOURCES: Partial<Record<Permission, PayrollChangeSource>> = {
  [P.PROJECT_TEAM_WRITE]: 'ASSIGNMENT',
  [P.PROJECT_TARGET_ASSIGN]: 'ASSIGNMENT',
};

/**
 * Любая правка проекта, его периодов и команды идёт через эти блокировки, поэтому здесь же,
 * в той же транзакции, об изменении узнаёт расчёт направления: AdWave (ТЗ 2.5 §3) или
 * Production (ADR-36 п. 9).
 */
@Injectable()
export class ProjectLocks {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly docs: DocumentsFacade,
    private readonly projects: ProjectRepository,
    private readonly changes: AdwavePayrollChanges,
    private readonly payroll: PayrollChanges,
  ) {}
  withDeal<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number | undefined,
    run: (deal: DocumentDeal) => Promise<T>,
  ) {
    return this.txHost.withTransaction(async () =>
      run(await this.docs.claimDeal(access, id, permission, version)),
    );
  }
  async withProject<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number | undefined,
    run: (project: ProjectRecord) => Promise<T>,
    source?: ChangeSource,
    payrollSource: PayrollChangeSource = PAYROLL_SOURCES[permission] ??
      'PROJECT',
  ) {
    const ref = await this.projects.get(access, id, permission);
    return this.txHost.withTransaction(async () => {
      // Раньше строк проекта: расчёт под этой же блокировкой ссылается на периоды и команду
      if (ref.rules.adwavePay) await this.changes.lock(ref.directionId);
      await this.docs.claimProjectDeal(access, ref.dealId, id, permission);
      await this.projects.claim(access, id, permission, version);
      const project = await this.projects.get(access, id, permission);
      const result = await run(project);
      if (project.rules.adwavePay)
        await this.changes.detect(
          project.directionId,
          source ?? {
            type: SOURCES[permission] ?? 'PROJECT',
            id,
            projectId: id,
            versionBefore: ref.version,
            versionAfter: project.version,
          },
        );
      else
        await this.payroll.inProject({
          source: payrollSource,
          sourceId: source?.id ?? id,
          projectId: id,
        });
      return result;
    });
  }

  async withPeriod<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number,
    run: (period: PeriodRecord, project: ProjectRecord) => Promise<T>,
  ) {
    const ref = await this.projects.period(access, id, permission);
    return this.withProject(
      access,
      ref.projectId,
      permission,
      undefined,
      async (project) => {
        await this.projects.claimPeriod(id, version);
        return run(await this.projects.period(access, id, permission), project);
      },
      {
        type: 'PERIOD',
        id,
        projectId: ref.projectId,
        versionBefore: version,
        versionAfter: version + 1,
      },
    );
  }
  async withAssignment<T>(
    access: AccessContext,
    id: string,
    permission: Permission,
    version: number,
    run: (
      assignment: AssignmentRecord,
      project: ProjectRecord | null,
      deal: DocumentDeal | null,
    ) => Promise<T>,
    payrollSource: PayrollChangeSource = 'ASSIGNMENT',
  ) {
    const ref = await this.projects.assignment(access, id, permission);
    const execute = async (
      project: ProjectRecord | null,
      deal: DocumentDeal | null,
    ) => {
      await this.projects.claimAssignment(id, version);
      return run(
        await this.projects.assignment(access, id, permission),
        project,
        deal,
      );
    };
    if (ref.projectId)
      return this.withProject(
        access,
        ref.projectId,
        permission,
        undefined,
        (p) => execute(p, null),
        {
          type: 'TEAM',
          id,
          projectId: ref.projectId,
          versionBefore: version,
          versionAfter: version + 1,
        },
        payrollSource,
      );
    if (!ref.dealId) throw new Error('Assignment has no parent');
    return this.withDeal(access, ref.dealId, permission, undefined, (d) =>
      execute(null, d),
    );
  }
}
