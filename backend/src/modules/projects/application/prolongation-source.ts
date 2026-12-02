import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ProjectDirectory } from '../../directory';
import { DocumentsFacade } from '../../documents';
import type { ProlongationFields } from './project.types';
@Injectable()
export class ProlongationSource {
  constructor(
    private readonly directory: ProjectDirectory,
    private readonly docs: DocumentsFacade,
  ) {}
  async validate(fields: ProlongationFields) {
    if (fields.result === 'NOT_EXTENDED' && fields.refusalReasonId)
      await this.directory.refusal(fields.refusalReasonId);
    else if (fields.refusalReasonId)
      throw new DomainError('PROJECT_PERIOD_INVALID');
  }
  version(access: AccessContext, id: string, dealId: string) {
    return this.docs.signedVersion(access, id, dealId, P.PROLONGATION_WRITE);
  }
}
