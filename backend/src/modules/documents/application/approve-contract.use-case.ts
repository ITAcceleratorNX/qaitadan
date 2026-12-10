import { DomainError } from '../../../platform/errors/domain-error';
import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { Clock } from '../../../platform/time/clock';
import { assertDecision, assertUnsigned } from '../domain/contract-policy';
import { ContractAudit } from './contract-audit';
import { ContractLocks } from './contract-locks';
import { ContractRepository } from './contract.repository';
import type { ContractDecision, ContractRecord } from './contracts.types';
import { ContractCommercialTerms } from './contract-commercial-terms';

@Injectable()
export class ApproveContractUseCase {
  constructor(
    private readonly locks: ContractLocks,
    private readonly contracts: ContractRepository,
    private readonly audit: ContractAudit,
    private readonly clock: Clock,
    private readonly commercial: ContractCommercialTerms,
  ) {}
  execute(access: AccessContext, id: string, decision: ContractDecision) {
    return this.locks.withVersion(
      access,
      id,
      P.CONTRACT_APPROVE,
      decision.version,
      async (before, head) => {
        assertUnsigned(head);
        if (decision.decision === 'APPROVED' && !decision.bothPartiesAgreed)
          throw new DomainError('CONTRACT_SIGNING_INCOMPLETE');
        assertDecision(before.status, decision.decision, decision.comment);
        if (decision.decision === 'APPROVED')
          await this.commercial.assert(
            access,
            head,
            before,
            P.CONTRACT_APPROVE,
          );
        const at = this.clock.now();
        const role = approverRole(access, head.directionId);
        const approval = await this.contracts.recordDecision(
          id,
          access.userId,
          role,
          decision,
          at,
        );
        await this.contracts.setVersionStatus(
          id,
          access.userId,
          decision.decision,
          at,
        );
        if (decision.decision === 'APPROVED')
          await this.supersede(access, head, at);
        const changed = await this.updateHead(
          access,
          head.id,
          id,
          decision.decision,
        );
        const after = await this.contracts.getVersion(
          access,
          id,
          P.CONTRACT_APPROVE,
        );
        await this.audit.head(head, changed);
        await this.audit.version(before, after);
        await this.audit.decision(
          approval.id,
          id,
          access.userId,
          decision.decision,
          decision.comment,
        );
        return after;
      },
    );
  }
  private async supersede(
    access: AccessContext,
    head: ContractRecord,
    at: Date,
  ) {
    if (!head.currentVersionId) return;
    const old = await this.contracts.getVersion(
      access,
      head.currentVersionId,
      P.CONTRACT_APPROVE,
    );
    await this.contracts.setVersionStatus(
      old.id,
      access.userId,
      'SUPERSEDED',
      at,
    );
    await this.audit.version(
      old,
      await this.contracts.getVersion(access, old.id, P.CONTRACT_APPROVE),
    );
  }
  private updateHead(
    access: AccessContext,
    contractId: string,
    versionId: string,
    decision: ContractDecision['decision'],
  ) {
    return this.contracts.save(contractId, access.userId, {
      status: decision === 'APPROVED' ? 'ON_APPROVAL' : 'DRAFT',
      ...(decision === 'APPROVED' ? { currentVersionId: versionId } : {}),
    });
  }
}

/** В каком качестве решено: первая из ролей пользователя, которая даёт право согласовать. */
function approverRole(access: AccessContext, directionId: string | null) {
  const [role] = access.rolesGranting(P.CONTRACT_APPROVE, directionId);
  // Маршрут уже проверил право, поэтому роль есть всегда
  if (!role) throw new Error('Approver has no role granting contract.approve');
  return role;
}
