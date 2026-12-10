import { Injectable } from '@nestjs/common';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ProjectDirectory } from '../../directory';
import { PaymentTermPins } from '../../finance';
import {
  assertOpenProject,
  assertAssignmentOpen,
  assertAssignmentPeriod,
  assertTeamLeadTarget,
} from '../domain/project-policy';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import { ProjectAudit } from './project-audit';
import { requestDate } from './project-bootstrap';
import type {
  AssignmentFields,
  EndFields,
  ProjectRecord,
  AssignmentRecord,
  ReplacementFields,
} from './project.types';
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly directory: ProjectDirectory,
    private readonly audit: ProjectAudit,
    private readonly terms: PaymentTermPins,
  ) {}
  create(
    access: AccessContext,
    id: string,
    version: number,
    fields: AssignmentFields,
    targetOnly = false,
  ) {
    const permission = targetOnly
      ? P.PROJECT_TARGET_ASSIGN
      : P.PROJECT_TEAM_WRITE;
    return this.locks.withProject(
      access,
      id,
      permission,
      version,
      async (project) => {
        assertOpenProject(project.status);
        const selection = await this.directory.assignment(
          fields.employeeId,
          fields.projectRoleId,
          project.directionId,
        );
        if (targetOnly) {
          assertTeamLeadTarget(
            project.rules,
            project.handedOverAt,
            selection.roleCode,
            selection.managerUserId === access.userId,
          );
          await this.takeLead(access, project);
        }
        const after = await this.insert(access, {
          ...fields,
          projectId: id,
          stage: 'CONFIRMED',
          paymentTermId: await this.pin(
            fields,
            selection.specializationId,
            project.directionId,
            access,
          ),
        });
        await this.audit.assignment(null, after);
        return after;
      },
    );
  }
  /**
   * Опер. директор выбирает условия оплаты назначения: базовые сотрудника или
   * индивидуальные этого назначения (ручная ставка). null — «Не согласована».
   */
  setPaymentTerm(
    access: AccessContext,
    id: string,
    version: number,
    paymentTermId: string | null,
    reason: string,
  ) {
    return this.locks.withAssignment(
      access,
      id,
      P.COMPENSATION_WRITE,
      version,
      async (before, project) => {
        assertAssignmentOpen(before.endReason);
        if (!project || before.stage !== 'CONFIRMED')
          throw new DomainError('NOT_FOUND');
        assertOpenProject(project.status);
        if (paymentTermId)
          await this.terms.assertPinnable(
            before.employeeId,
            paymentTermId,
            before.id,
            before.validFrom > requestDate(access)
              ? before.validFrom
              : requestDate(access),
          );
        const after = await this.projects.setPaymentTerm(id, paymentTermId);
        await this.audit.assignment(before, after, reason);
        return after;
      },
    );
  }
  preliminary(
    access: AccessContext,
    id: string,
    version: number,
    fields: AssignmentFields,
  ) {
    return this.locks.withDeal(
      access,
      id,
      P.PRELIMINARY_TEAM_WRITE,
      version,
      async (deal) => {
        if (
          deal.stage !== 'CONTRACT_APPROVAL' ||
          deal.status !== 'OPEN' ||
          !deal.directionId
        )
          throw new DomainError('CONTRACT_DEAL_STAGE_INVALID');
        await this.directory.assignment(
          fields.employeeId,
          fields.projectRoleId,
          deal.directionId,
        );
        const after = await this.insert(access, {
          ...fields,
          dealId: id,
          stage: 'PRELIMINARY',
        });
        await this.audit.assignment(null, after);
        return after;
      },
    );
  }
  replace(
    access: AccessContext,
    id: string,
    version: number,
    fields: ReplacementFields,
    permission: Permission,
  ) {
    const comment = fields.comment.trim();
    if (!comment)
      throw new DomainError('ASSIGNMENT_REPLACEMENT_REASON_REQUIRED');
    return this.locks.withAssignment(
      access,
      id,
      permission,
      version,
      async (before, project, deal) => {
        assertAssignmentOpen(before.endReason);
        const directionId = project?.directionId ?? deal?.directionId;
        if (!directionId) throw new DomainError('ASSIGNMENT_EMPLOYEE_INVALID');
        if (project) assertOpenProject(project.status);
        const selected = await this.directory.assignment(
          fields.employeeId,
          fields.projectRoleId,
          directionId,
        );
        if (permission === P.PROJECT_TARGET_ASSIGN) {
          const checked = this.target(access, project, before);
          assertTeamLeadTarget(
            checked.rules,
            checked.handedOverAt,
            selected.roleCode,
            selected.managerUserId === access.userId,
          );
        }
        const from = fields.validFrom ?? requestDate(access);
        assertAssignmentPeriod(before.validFrom, from);
        // Закрытие выполняется до вставки, чтобы EXCLUDE допускал замену тем же сотрудником.
        await this.projects.closeAssignment(id, from, 'REPLACED', comment);
        const after = await this.insert(access, {
          employeeId: fields.employeeId,
          projectRoleId: fields.projectRoleId,
          validTo: fields.validTo,
          validFrom: from,
          stage: before.stage,
          ...(before.projectId
            ? {
                projectId: before.projectId,
                paymentTermId: await this.pin(
                  { ...fields, validFrom: from },
                  selected.specializationId,
                  directionId,
                  access,
                ),
              }
            : { dealId: requiredDealId(before) }),
        });
        const linked = await this.projects.setReplacement(id, after.id);
        await this.audit.assignment(before, linked);
        await this.audit.assignment(null, after);
        return after;
      },
    );
  }
  end(
    access: AccessContext,
    id: string,
    version: number,
    { endsOn, reason, comment }: EndFields,
    permission: Permission,
  ) {
    return this.locks.withAssignment(
      access,
      id,
      permission,
      version,
      async (before, project) => {
        assertAssignmentOpen(before.endReason);
        if (project) assertOpenProject(project.status);
        if (permission === P.PROJECT_TARGET_ASSIGN)
          this.target(access, project, before);
        const end = endsOn ?? requestDate(access);
        assertAssignmentPeriod(before.validFrom, end);
        const after = await this.projects.closeAssignment(
          id,
          end,
          reason,
          comment?.trim() || null,
        );
        await this.audit.assignment(before, after);
        return after;
      },
    );
  }
  /** Действующие на начало назначения базовые условия, если они однозначны (D5). */
  private pin(
    fields: AssignmentFields,
    specializationId: string | null,
    directionId: string,
    access: AccessContext,
  ) {
    return this.terms.pinnable(
      fields.employeeId,
      specializationId,
      directionId,
      fields.validFrom ?? requestDate(access),
    );
  }
  private insert(
    access: AccessContext,
    fields: AssignmentFields & {
      projectId?: string;
      dealId?: string;
      stage: 'PRELIMINARY' | 'CONFIRMED';
      paymentTermId?: string | null;
    },
  ) {
    const from = fields.validFrom ?? requestDate(access);
    assertAssignmentPeriod(from, fields.validTo ?? null);
    return this.projects.createAssignment(access.userId, {
      ...fields,
      validFrom: from,
    });
  }
  private target(
    access: AccessContext,
    project: ProjectRecord | null,
    before: AssignmentRecord,
  ) {
    if (!project) throw new DomainError('NOT_FOUND');
    assertTeamLeadTarget(
      project.rules,
      project.handedOverAt,
      before.roleCode,
      before.managerUserId === access.userId,
    );
    return project;
  }
  /**
   * Тимлид берёт переданный проект (Adwave). Проект под блокировкой версии, поэтому из двух
   * тимлидов берёт один, второй получает PROJECT_ALREADY_CLAIMED (решение ПМ В6).
   */
  private async takeLead(access: AccessContext, project: ProjectRecord) {
    if (await this.projects.ownLeadAssignment(access, project.id)) return;
    if (
      project.responsibleUserId &&
      project.responsibleUserId !== access.userId
    )
      throw new DomainError('PROJECT_ALREADY_CLAIMED');
    if (!access.employeeId)
      throw new DomainError('ASSIGNMENT_EMPLOYEE_INVALID');
    const roleId = await this.directory.roleId('TEAM_LEAD');
    await this.directory.assignment(
      access.employeeId,
      roleId,
      project.directionId,
    );
    const created = await this.insert(access, {
      employeeId: access.employeeId,
      projectRoleId: roleId,
      projectId: project.id,
      stage: 'CONFIRMED',
    });
    await this.audit.assignment(null, created);
    if (!project.responsibleUserId) {
      await this.projects.update(access.userId, project.id, {
        responsibleUserId: access.userId,
      });
      await this.audit.head(
        project,
        await this.projects.get(access, project.id, P.PROJECT_TARGET_ASSIGN),
      );
    }
  }
}

function requiredDealId(before: AssignmentRecord): string {
  if (!before.dealId) throw new Error('Assignment has no deal');
  return before.dealId;
}
