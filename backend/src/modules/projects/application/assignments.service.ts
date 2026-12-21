import { Injectable } from '@nestjs/common';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ProjectDirectory } from '../../directory';
import { AdwaveRates, PaymentTermPins } from '../../finance';
import { createHash } from 'node:crypto';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { AssignmentShares } from './assignment-shares';
import { assertShare } from '../domain/share-allocation';
import Decimal from 'decimal.js';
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
import { businessDateToUtc } from '../../../platform/time/business-date';
import type {
  AssignmentFields,
  EndFields,
  ProjectRecord,
  AssignmentRecord,
  ReplacementFields,
  TransferFields,
} from './project.types';
@Injectable()
export class AssignmentsService {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly directory: ProjectDirectory,
    private readonly audit: ProjectAudit,
    private readonly terms: PaymentTermPins,
    private readonly rates: AdwaveRates,
    private readonly shares: AssignmentShares,
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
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
        await this.checkShares(access, project, fields);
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
        await this.rates.bind(after.id, access.userId);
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
        const sharePercent = fields.sharePercent ?? before.sharePercent;
        if (project && before.stage === 'CONFIRMED')
          await this.checkShares(
            access,
            project,
            { ...fields, validFrom: from, sharePercent },
            [before.id],
          );
        // Закрытие выполняется до вставки, чтобы EXCLUDE допускал замену тем же сотрудником.
        await this.projects.closeAssignment(id, from, 'REPLACED', comment);
        const after = await this.insert(access, {
          employeeId: fields.employeeId,
          projectRoleId: fields.projectRoleId,
          validTo: fields.validTo,
          validFrom: from,
          stage: before.stage,
          sharePercent,
          ...(before.projectId
            ? {
                projectId: before.projectId,
                // Та же роль: передаваемая часть сохраняет исходную ставку (ТЗ 2.1 §4)
                transferSourceId:
                  fields.projectRoleId === before.projectRoleId
                    ? before.id
                    : null,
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
        await this.rates.bind(after.id, access.userId);
        return after;
      },
    );
  }
  /**
   * Передать участие с даты (ТЗ 2.1 §5): вся доля или её часть. Одной транзакцией прежнее
   * назначение закрывается, остаток доли закрепляется за прежним исполнителем, получатель
   * получает новое назначение со ссылкой на источник ставки. Повтор с тем же ключом
   * возвращает прежний результат.
   */
  async transfer(
    access: AccessContext,
    id: string,
    version: number,
    fields: TransferFields,
    permission: Permission,
  ) {
    const comment = fields.comment.trim();
    if (!comment)
      throw new DomainError('ASSIGNMENT_REPLACEMENT_REASON_REQUIRED');
    assertShare(fields.sharePercent);
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          id,
          fields.employeeId,
          fields.validFrom,
          new Decimal(fields.sharePercent).toFixed(),
          comment,
        ]),
      )
      .digest('hex');
    const repeated = await this.repeated(
      access,
      fields.idempotencyKey,
      hash,
      permission,
    );
    if (repeated) return repeated;
    return this.locks.withAssignment(
      access,
      id,
      permission,
      version,
      async (before, project) => {
        assertAssignmentOpen(before.endReason);
        if (!project || before.stage !== 'CONFIRMED' || !before.projectId)
          throw new DomainError('NOT_FOUND');
        assertOpenProject(project.status);
        const from = fields.validFrom;
        const share = new Decimal(fields.sharePercent);
        const own = new Decimal(before.sharePercent);
        if (
          from <= before.validFrom ||
          (before.validTo !== null && from >= before.validTo) ||
          share.gt(own) ||
          fields.employeeId === before.employeeId
        )
          throw new DomainError('TRANSFER_INVALID', {
            field: share.gt(own) ? 'sharePercent' : 'validFrom',
          });
        const selected = await this.directory.assignment(
          fields.employeeId,
          before.projectRoleId,
          project.directionId,
        );
        if (permission === P.PROJECT_TARGET_ASSIGN) {
          this.target(access, project, before);
          assertTeamLeadTarget(
            project.rules,
            project.handedOverAt,
            selected.roleCode,
            selected.managerUserId === access.userId,
          );
        }
        if (await this.rates.applies(project.directionId))
          await this.shares.assertInsidePeriods(
            project.id,
            from,
            before.validTo,
          );
        const recipient = await this.openOf(
          access,
          permission,
          before.projectId,
          fields.employeeId,
          before.projectRoleId,
          from,
        );
        // Объединить доли можно, только если у получателя тот же срок окончания
        if (
          recipient &&
          (recipient.validFrom >= from || recipient.validTo !== before.validTo)
        )
          throw new DomainError('TRANSFER_INVALID', { field: 'employeeId' });
        const touched: AssignmentRecord[] = [];
        const closed = await this.projects.closeAssignment(
          id,
          from,
          'REPLACED',
          comment,
        );
        touched.push(closed);
        await this.audit.assignment(before, closed);
        const base = {
          projectId: before.projectId,
          projectRoleId: before.projectRoleId,
          stage: 'CONFIRMED' as const,
          validFrom: from,
          validTo: before.validTo,
          transferSourceId: before.id,
        };
        if (share.lt(own)) {
          const rest = await this.projects.createAssignment(access.userId, {
            ...base,
            employeeId: before.employeeId,
            sharePercent: own.minus(share).toFixed(),
            paymentTermId: before.paymentTermId,
          });
          await this.audit.assignment(null, rest);
          touched.push(rest);
        }
        let received = share;
        if (recipient) {
          // У получателя уже есть участие в роли: доли объединяются с даты передачи
          const ended = await this.projects.closeAssignment(
            recipient.id,
            from,
            'REPLACED',
            comment,
          );
          await this.audit.assignment(recipient, ended);
          touched.push(ended);
          received = received.plus(recipient.sharePercent);
        }
        const created = await this.projects.createAssignment(access.userId, {
          ...base,
          employeeId: fields.employeeId,
          validTo: recipient ? recipient.validTo : before.validTo,
          sharePercent: received.toFixed(),
          paymentTermId: await this.pin(
            {
              employeeId: fields.employeeId,
              projectRoleId: before.projectRoleId,
              validFrom: from,
            },
            selected.specializationId,
            project.directionId,
            access,
          ),
        });
        await this.audit.assignment(null, created);
        const linked = await this.projects.setReplacement(id, created.id);
        touched[0] = linked;
        touched.push(created);
        // Итог проверяется по дням так же, как обычное назначение
        if (await this.rates.applies(project.directionId))
          await this.shares.assertFits(
            project.id,
            before.projectRoleId,
            {
              from: created.validFrom,
              to: created.validTo,
              share: created.sharePercent,
            },
            [created.id],
          );
        for (const row of touched.slice(1))
          if (!row.endReason) await this.rates.bind(row.id, access.userId);
        const origin = await this.rootOf(before);
        const result = {
          assignments: touched.map((row) => row.id),
          rateOriginAssignmentId: origin,
        };
        await this.txHost.tx.adwaveTransfer.create({
          data: {
            idempotencyKey: fields.idempotencyKey,
            actorId: access.userId,
            sourceAssignmentId: id,
            requestHash: hash,
            result,
          },
        });
        return { assignments: touched, rateOriginAssignmentId: origin };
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
  /** Для AdWave: сумма долей роли по дням и границы периода — до записи назначения. */
  private async checkShares(
    access: AccessContext,
    project: ProjectRecord,
    fields: AssignmentFields,
    exclude: readonly string[] = [],
  ) {
    const from = fields.validFrom ?? requestDate(access);
    const to = fields.validTo ?? null;
    const share = fields.sharePercent ?? '100';
    assertShare(share);
    // Доли и границы периода — правило AdWave; прежняя логика других направлений не меняется
    if (!(await this.rates.applies(project.directionId))) return;
    await this.shares.assertInsidePeriods(project.id, from, to);
    await this.shares.assertFits(
      project.id,
      fields.projectRoleId,
      { from, to, share },
      exclude,
    );
  }
  /** Повтор передачи с тем же ключом: прежний результат или конфликт ключа. */
  private async repeated(
    access: AccessContext,
    key: string,
    hash: string,
    permission: Permission,
  ) {
    const found = await this.txHost.tx.adwaveTransfer.findUnique({
      where: {
        actorId_idempotencyKey: { actorId: access.userId, idempotencyKey: key },
      },
    });
    if (!found) return null;
    if (found.requestHash !== hash)
      throw new DomainError('TRANSFER_KEY_REUSED');
    const saved = found.result as {
      assignments: string[];
      rateOriginAssignmentId: string;
    };
    const rows: AssignmentRecord[] = [];
    for (const assignmentId of saved.assignments)
      rows.push(
        await this.projects.assignment(access, assignmentId, permission),
      );
    return {
      assignments: rows,
      rateOriginAssignmentId: saved.rateOriginAssignmentId,
    };
  }
  /** Открытое на дату участие сотрудника в роли проекта. */
  private async openOf(
    access: AccessContext,
    permission: Permission,
    projectId: string,
    employeeId: string,
    projectRoleId: string,
    date: string,
  ) {
    const row = await this.txHost.tx.projectAssignment.findFirst({
      where: {
        projectId,
        employeeId,
        projectRoleId,
        stage: 'CONFIRMED',
        endReason: null,
        OR: [{ validTo: null }, { validTo: { gt: businessDateToUtc(date) } }],
      },
      select: { id: true },
    });
    return row ? this.projects.assignment(access, row.id, permission) : null;
  }
  /** Исходное назначение цепочки передач: его ставка применяется к переданной части. */
  private async rootOf(before: AssignmentRecord) {
    let current = { id: before.id, source: before.transferSourceId };
    for (let i = 0; i < 100 && current.source; i++) {
      const next = await this.txHost.tx.projectAssignment.findUnique({
        where: { id: current.source },
        select: { id: true, transferSourceId: true },
      });
      if (!next) break;
      current = { id: next.id, source: next.transferSourceId };
    }
    return current.id;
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
      transferSourceId?: string | null;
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
