import { Injectable } from '@nestjs/common';
import type { AccessContext } from '../../../access/policy';
import { ProposalsService } from './proposals.service';
export type ClientProposalView = Awaited<
  ReturnType<ProposalsService['preview']>
>;
export abstract class ProposalRenderer {
  abstract render(
    view: ClientProposalView,
  ): Promise<{ fileName: string; mimeType: string; base64: string }>;
}
@Injectable()
export class ProposalExport {
  constructor(
    private readonly proposals: ProposalsService,
    private readonly renderer: ProposalRenderer,
  ) {}
  async generate(access: AccessContext, id: string) {
    return this.renderer.render(await this.proposals.preview(access, id));
  }
}
