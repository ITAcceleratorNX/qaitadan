import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ProjectDirectory } from '../../directory';
import type { DocumentDeal, ContractRecord } from '../../documents';
import { PayrollChanges } from '../../finance';
import { launchStart } from '../domain/launch-readiness';
import { periodDates, assertPeriodDates } from '../domain/project-policy';
import { ProjectRepository } from './project.repository';
import { ProjectAudit } from './project-audit';
import { StrategySessions } from './strategy-sessions';
import type { CreateProject } from './project.types';
export function requestDate(access: AccessContext): string {
  if (!access.businessDate)
    throw new Error(
      'Project operation requires the business date of the request',
    );
  return access.businessDate;
}
@Injectable()
export class ProjectBootstrap {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly directory: ProjectDirectory,
    private readonly audit: ProjectAudit,
    private readonly sessions: StrategySessions,
    private readonly payroll: PayrollChanges,
  ) {}
  async execute(
    access: AccessContext,
    deal: DocumentDeal,
    contract: ContractRecord,
    fields: CreateProject,
  ) {
    const source = contract.currentVersion;
    if (!source || !deal.directionId)
      throw new DomainError('PROJECT_SIGNED_CONTRACT_REQUIRED');
    const rules = await this.directory.rules(deal.directionId);
    if (fields.responsibleUserId)
      await this.directory.responsible(
        fields.responsibleUserId,
        deal.directionId,
        rules.ownerRoleCode,
      );
    const start = launchStart(
      { signedOn: contract.signedOn, version: source },
      fields,
    );
    if (!start) throw new DomainError('PROJECT_LAUNCH_START_MISSING');
    const dates = fields.endsOn
      ? { startsOn: start, endsOn: fields.endsOn }
      : periodDates(start, source);
    assertPeriodDates(dates);
    const headFields = {
      name: fields.name,
      description: fields.description,
      responsibleUserId: fields.responsibleUserId,
    };
    const created = await this.projects.create(
      access.userId,
      deal,
      contract.id,
      headFields,
    );
    const head = await this.projects.get(access, created.id, P.PROJECT_CREATE);
    const period = await this.projects.createPeriod(
      access.userId,
      head,
      dates,
      rules.prolongationLeadDays,
      source,
    );
    await this.audit.period(null, period);
    const after = await this.projects.get(access, head.id, P.PROJECT_CREATE);
    await this.audit.head(null, after);
    await this.sessions.sync(after);
    if (!after.rules.adwavePay)
      await this.payroll.inProject({
        source: 'PROJECT',
        sourceId: after.id,
        projectId: after.id,
      });
    return after;
  }
}
