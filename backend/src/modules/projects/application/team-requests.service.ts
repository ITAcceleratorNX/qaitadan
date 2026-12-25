import { Injectable } from '@nestjs/common';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { IdempotentRequests } from '../../../platform/idempotency';
import { AssignmentTermsService } from './assignment-terms.service';
import { AssignmentsService } from './assignments.service';
import { ProjectScopeService } from './project-scope.service';
import { ProjectRepository } from './project.repository';
import type {
  AssignmentFields,
  AssignmentRecord,
  ReplacementFields,
  ScopeHandover,
  TermChoice,
} from './project.types';

type Keyed<T> = T & { readonly idempotencyKey?: string };

/**
 * Запросы команды, которые клиент может повторить (ТЗ Production 3.1 §6): тот же ключ и то же
 * тело возвращают прежний результат. Доступ проверяется и при повторе.
 */
@Injectable()
export class TeamRequestsService {
  constructor(
    private readonly projects: ProjectRepository,
    private readonly assignments: AssignmentsService,
    private readonly scope: ProjectScopeService,
    private readonly terms: AssignmentTermsService,
    private readonly requests: IdempotentRequests,
  ) {}

  async create(
    access: AccessContext,
    projectId: string,
    version: number,
    { idempotencyKey: key, ...fields }: Keyed<AssignmentFields>,
    targetOnly = false,
  ) {
    const permission = targetOnly
      ? P.PROJECT_TARGET_ASSIGN
      : P.PROJECT_TEAM_WRITE;
    await this.projects.get(access, projectId, permission);
    return this.once(
      access,
      permission,
      {
        operation: 'assignment.create',
        key,
        body: { projectId, version, ...fields },
      },
      () =>
        this.assignments.create(access, projectId, version, fields, targetOnly),
    );
  }

  /** Замена вместе с передачей остатка плана: одной транзакцией или никак. */
  async replace(
    access: AccessContext,
    id: string,
    version: number,
    {
      idempotencyKey: key,
      handover = [],
      ...fields
    }: Keyed<
      ReplacementFields & { readonly handover?: readonly ScopeHandover[] }
    >,
    permission: Permission,
  ) {
    await this.projects.assignment(access, id, permission);
    return this.once(
      access,
      permission,
      {
        operation: 'assignment.replace',
        key,
        body: { id, version, handover, ...fields },
      },
      async () => {
        const after = await this.assignments.replace(
          access,
          id,
          version,
          fields,
          permission,
        );
        if (after.projectId)
          await this.scope.handOver(after.projectId, id, after.id, handover);
        return after;
      },
    );
  }

  async chooseTerm(
    access: AccessContext,
    id: string,
    version: number,
    { idempotencyKey: key, ...choice }: Keyed<TermChoice>,
  ) {
    const permission = P.COMPENSATION_WRITE;
    await this.projects.assignment(access, id, permission);
    return this.once(
      access,
      permission,
      {
        operation: 'assignment.payment-term',
        key,
        body: { id, version, ...choice },
      },
      () => this.terms.choose(access, id, version, choice),
    );
  }

  private async once(
    access: AccessContext,
    permission: Permission,
    request: { operation: string; key?: string; body: unknown },
    action: () => Promise<AssignmentRecord>,
  ) {
    const { id } = await this.requests.run(
      { actorId: access.userId, ...request },
      async () => ({ id: (await action()).id }),
    );
    return this.projects.assignment(access, id, permission);
  }
}
