import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { PaymentTermPins } from '../../finance';
import {
  assertAssignmentOpen,
  assertOpenProject,
} from '../domain/project-policy';
import { ProjectAudit } from './project-audit';
import { requestDate } from './project-bootstrap';
import { ProjectLocks } from './project-locks';
import { ProjectRepository } from './project.repository';
import type { AssignmentRecord, TermChoice } from './project.types';

/** Условия оплаты участника по отрезкам (ТЗ Production 3.1 §3, ADR-35 п. 4). */
@Injectable()
export class AssignmentTermsService {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly projects: ProjectRepository,
    private readonly terms: PaymentTermPins,
    private readonly audit: ProjectAudit,
  ) {}

  /**
   * Опер. директор выбирает условия: базовые сотрудника или индивидуальные этого назначения.
   * С датой позже последней смены начинается новый отрезок, прежний остаётся как был. Без
   * даты или с датой последней смены исправляется последний отрезок. null — «Не согласована».
   */
  choose(
    access: AccessContext,
    id: string,
    version: number,
    { paymentTermId, validFrom, reason }: TermChoice,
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
        const latest =
          before.termSegments.at(-1)?.validFrom ?? before.validFrom;
        const from = validFrom ?? latest;
        assertChangeDate(before, latest, from);
        if (paymentTermId && project.rules.adwavePay)
          throw new DomainError('ADWAVE_TERMS_ONLY');
        if (paymentTermId)
          await this.terms.assertPinnable(
            before.employeeId,
            paymentTermId,
            before.id,
            validFrom ?? later(before.validFrom, requestDate(access)),
          );
        const after =
          from === latest
            ? await this.projects.setPaymentTerm(id, paymentTermId)
            : await this.projects.addTermSegment(before, paymentTermId, from);
        await this.audit.assignment(before, after, reason);
        return after;
      },
    );
  }
}

const later = (a: string, b: string) => (a > b ? a : b);

/** Прошлые отрезки не переписываются: менять можно с последней смены и до конца участия. */
function assertChangeDate(
  { validTo }: AssignmentRecord,
  latest: string,
  from: string,
) {
  if (from < latest || (validTo !== null && from >= validTo))
    throw new DomainError('ASSIGNMENT_TERM_DATE_INVALID', {
      field: 'validFrom',
      from: latest,
      before: validTo,
    });
}
