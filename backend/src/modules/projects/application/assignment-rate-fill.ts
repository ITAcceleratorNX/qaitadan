import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import {
  type NewBaseTerm,
  PaymentTermHook,
  PaymentTermPins,
  type ProjectRates,
} from '../../finance';
import { ProjectAudit } from './project-audit';
import { ProjectRepository } from './project.repository';

/**
 * Схемы со ставкой за проект. Оклад и сдельная ставка не подставляются: закреплённые
 * первыми, они скрыли бы ставку за проект, которую добавят следом, и участие осталось бы
 * без оплаты незаметно.
 */
const PROJECT_RATE_SCHEMES = new Set(['PER_PROJECT', 'FIXED_PLUS_PER_PROJECT']);

/**
 * Сотрудника назначили раньше, чем согласовали ставку: новые условия закрепляются в его
 * назначениях без ставки (ADR-27 D5). Правило то же, что при назначении: условия действуют
 * на его начало (или на дату, с которой ставку сняли) и подходят однозначно. Закреплённые ставки не меняются.
 */
@Injectable()
export class AssignmentRateFill implements OnModuleInit {
  constructor(
    private readonly hook: PaymentTermHook,
    private readonly projects: ProjectRepository,
    private readonly terms: PaymentTermPins,
    private readonly audit: ProjectAudit,
  ) {}
  onModuleInit() {
    this.hook.register({
      lock: (employeeId) => this.projects.lockWithoutTerm(employeeId),
      created: (access, term) => this.fill(access, term),
    });
  }
  private async fill(
    access: AccessContext,
    term: NewBaseTerm,
  ): Promise<ProjectRates> {
    const rows = await this.projects.withoutTerm(access, term.employeeId);
    let filled = 0;
    if (PROJECT_RATE_SCHEMES.has(term.scheme))
      for (const { assignment, specializationId, directionId } of rows) {
        const suitable = await this.terms.pinnable(
          term.employeeId,
          specializationId,
          directionId,
          assignment.termSegments.at(-1)?.validFrom ?? assignment.validFrom,
        );
        if (suitable !== term.id) continue;
        await this.projects.claimAssignment(assignment.id, assignment.version);
        const after = await this.projects.setPaymentTerm(
          assignment.id,
          term.id,
        );
        await this.audit.assignment(assignment, after, term.reason);
        filled++;
      }
    return { filled, missing: rows.length - filled };
  }
}
