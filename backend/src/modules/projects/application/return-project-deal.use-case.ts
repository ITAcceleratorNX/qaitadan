import { Injectable } from '@nestjs/common';
import { type AccessContext, P } from '../../../access/policy';
import { DocumentsFacade } from '../../documents';
import { ProjectLocks } from './project-locks';
import { AssignmentConversion } from './assignment-conversion';
@Injectable()
export class ReturnProjectDealUseCase {
  constructor(
    private readonly locks: ProjectLocks,
    private readonly conversion: AssignmentConversion,
    private readonly docs: DocumentsFacade,
  ) {}
  execute(access: AccessContext, id: string, version: number, comment: string) {
    return this.locks.withDeal(
      access,
      id,
      P.DEAL_WRITE,
      version,
      async (before) => {
        await this.conversion.remove(access, id);
        return this.docs.completeReturn(access, before, comment);
      },
    );
  }
}
