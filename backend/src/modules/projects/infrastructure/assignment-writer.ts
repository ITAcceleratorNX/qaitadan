import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  ownProjectAssignment,
} from '../../../access/policy';
import { businessDateToUtc } from '../../../platform/time/business-date';
import type {
  AssignmentRecord,
  NewAssignment,
} from '../application/project.types';
import type { AssignmentEnd } from '../domain/project-policy';
import { ASSIGNMENT_INCLUDE, toAssignment } from './project-mapping';
@Injectable()
export class AssignmentWriter {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
  ) {}
  async create(actorId: string, fields: NewAssignment) {
    return toAssignment(
      await this.txHost.tx.projectAssignment.create({
        data: {
          ...fields,
          validFrom: businessDateToUtc(fields.validFrom),
          validTo: fields.validTo ? businessDateToUtc(fields.validTo) : null,
          assignedById: actorId,
        },
        include: ASSIGNMENT_INCLUDE,
      }),
    );
  }
  async close(
    id: string,
    endsOn: string,
    reason: AssignmentEnd,
    comment?: string | null,
  ) {
    return toAssignment(
      await this.txHost.tx.projectAssignment.update({
        where: { id },
        data: {
          validTo: businessDateToUtc(endsOn),
          endReason: reason,
          endComment: comment ?? null,
        },
        include: ASSIGNMENT_INCLUDE,
      }),
    );
  }
  async preliminary(dealId: string) {
    return (
      await this.txHost.tx.projectAssignment.findMany({
        where: { dealId, stage: 'PRELIMINARY', endReason: null },
        include: ASSIGNMENT_INCLUDE,
        orderBy: { id: 'asc' },
      })
    ).map(toAssignment);
  }
  async ownLead(access: AccessContext, projectId: string) {
    return (
      (await this.txHost.tx.projectAssignment.count({
        where: {
          AND: [
            ownProjectAssignment(access),
            { projectId, projectRole: { code: 'TEAM_LEAD' } },
          ],
        },
      })) > 0
    );
  }
  async lockWithoutTerm(employeeId: string) {
    await this.txHost.tx.$queryRaw`
      SELECT id FROM project_assignments
      WHERE employee_id = ${employeeId}::uuid AND stage = 'CONFIRMED'
        AND end_reason IS NULL AND payment_term_id IS NULL
      ORDER BY id FOR UPDATE`;
  }
  /** Новый отрезок: часть до `validFrom` остаётся с прежними условиями. */
  async addTermSegment(
    { id, employeeId }: AssignmentRecord,
    paymentTermId: string | null,
    validFrom: string,
  ) {
    await this.txHost.tx.projectAssignmentTerm.create({
      data: {
        assignmentId: id,
        employeeId,
        paymentTermId,
        validFrom: businessDateToUtc(validFrom),
      },
    });
    return this.setPaymentTerm(id, paymentTermId);
  }
  /** Условия последнего отрезка: сам отрезок обновляет trg_assignments_terms_sync. */
  async setPaymentTerm(id: string, paymentTermId: string | null) {
    return toAssignment(
      await this.txHost.tx.projectAssignment.update({
        where: { id },
        data: { paymentTermId },
        include: ASSIGNMENT_INCLUDE,
      }),
    );
  }
  async setReplacement(id: string, replacementId: string) {
    return toAssignment(
      await this.txHost.tx.projectAssignment.update({
        where: { id },
        data: { replacedByAssignmentId: replacementId },
        include: ASSIGNMENT_INCLUDE,
      }),
    );
  }
}
