import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import type { PageRequest } from '../../../platform/http/page';
import { DocumentsFacade } from '../../documents';
import { assessLaunchReadiness } from '../domain/launch-readiness';

/**
 * «Ожидают запуска» (ADR-27, D1): выигранные сделки с подписанным основным договором и без
 * проекта, у каждой — те же проблемы данных, что вернул бы запуск.
 */
@Injectable()
export class LaunchQueue {
  constructor(private readonly docs: DocumentsFacade) {}
  async list(access: AccessContext, page: PageRequest) {
    const rows = await this.docs.awaitingLaunch(access, P.PROJECT_CREATE, page);
    return {
      ...rows,
      items: rows.items.map(
        ({ contract, dealNumber, dealTitle, clientName }) => ({
          dealId: contract.dealId,
          dealNumber,
          dealTitle,
          clientId: contract.clientId,
          clientName,
          directionId: contract.directionId,
          contractId: contract.id,
          contractNumber: contract.number,
          signedOn: contract.signedOn,
          problems: contract.currentVersion
            ? assessLaunchReadiness({
                signedOn: contract.signedOn,
                version: contract.currentVersion,
              })
            : [{ code: 'PROJECT_SIGNED_CONTRACT_REQUIRED' }],
        }),
      ),
    };
  }
}
