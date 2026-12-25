import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import type { PageRequest } from '../../../platform/http/page';
import { IdempotentRequests } from '../../../platform/idempotency';
import {
  type PayPercentFields,
  type PayPercentRecord,
  PayPercentStore,
} from './pay-percent.store';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import type { AssignmentRecord } from './project.types';

/**
 * Процент для оплаты по назначению и договорному периоду (ТЗ Production 3.1 §4, ADR-35 п. 5).
 * Каждое решение — новая версия с причиной. Закрытое участие и завершённый проект не мешают:
 * процент за прошлый период часто вводят после его конца.
 */
@Injectable()
export class AssignmentPayPercentsService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly percents: PayPercentStore,
    private readonly locks: ProjectLocks,
    private readonly requests: IdempotentRequests,
    private readonly audit: AuditWriter,
  ) {}

  async list(access: AccessContext, assignmentId: string, page: PageRequest) {
    await this.projects.assignment(access, assignmentId, P.COMPENSATION_READ);
    return this.percents.list(assignmentId, page);
  }

  async choose(
    access: AccessContext,
    assignmentId: string,
    version: number,
    fields: PayPercentFields,
    idempotencyKey: string,
  ) {
    // До проверки повтора: отозванный доступ не должен открывать прежний ответ
    await this.projects.assignment(access, assignmentId, P.COMPENSATION_WRITE);
    if ((fields.source === 'MANUAL') !== (fields.percent != null))
      throw new DomainError('ASSIGNMENT_PAY_PERCENT_INVALID', {
        field: 'percent',
      });
    const { id } = await this.requests.run(
      {
        actorId: access.userId,
        operation: 'assignment.pay-percent',
        key: idempotencyKey,
        body: { assignmentId, version, ...fields },
      },
      () => this.append(access, assignmentId, version, fields),
    );
    return this.percents.get(id);
  }

  private append(
    access: AccessContext,
    assignmentId: string,
    version: number,
    fields: PayPercentFields,
  ) {
    return this.locks.withAssignment(
      access,
      assignmentId,
      P.COMPENSATION_WRITE,
      version,
      async (assignment, project) => {
        if (!project || assignment.stage !== 'CONFIRMED')
          throw new DomainError('NOT_FOUND');
        if (project.rules.adwavePay)
          throw new DomainError('ASSIGNMENT_PAY_PERCENT_NOT_USED');
        const { projectPeriodId } = fields;
        await this.assertParticipated(assignment, project.id, projectPeriodId);
        const before = await this.percents.latest(
          assignmentId,
          projectPeriodId,
        );
        const after = await this.percents.append({
          ...fields,
          projectId: project.id,
          assignmentId,
          versionNo: (before?.versionNo ?? 0) + 1,
          createdById: access.userId,
        });
        await this.audit.recordChange({
          entityType: 'AssignmentPayPercent',
          entityId: after.id,
          before: before && auditState(assignmentId, before),
          after: auditState(assignmentId, after),
          reason: fields.reason,
        });
        return { id: after.id };
      },
      'PAY_PERCENT',
    );
  }

  private async assertParticipated(
    { validFrom, validTo }: AssignmentRecord,
    projectId: string,
    periodId: string,
  ) {
    const period = await this.percents.period(projectId, periodId);
    const inside =
      period &&
      validFrom <= period.endsOn &&
      (validTo === null || validTo > period.startsOn);
    if (!inside) throw new DomainError('ASSIGNMENT_PAY_PERCENT_PERIOD_INVALID');
  }
}

const auditState = (
  assignmentId: string,
  { projectPeriodId, versionNo, source, percent }: PayPercentRecord,
) => ({ assignmentId, projectPeriodId, versionNo, source, percent });
