import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentAccess,
  type AccessContext,
  P,
  RequirePermission,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { ProposalPublication } from '../application/proposal-publication';
import { ProposalExport } from '../application/proposal-export';
import { presentProposal } from './deal.presenter';
import {
  GeneralProposalDto,
  EditGeneralProposalDto,
  ProposalPdfResponse,
  ReviseProposalDto,
} from './dto/proposal-document.dto';
import { ProposalResponse } from './dto/proposal-response.dto';
@ApiTags('proposal-documents')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProposalPublicationController {
  constructor(
    private readonly publications: ProposalPublication,
    private readonly pdf: ProposalExport,
  ) {}
  @Post('deals/:dealId/general-proposals')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse, 'one', 201)
  async general(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body() body: GeneralProposalDto,
  ) {
    return presentProposal(
      await this.publications.general(access, dealId, body),
    );
  }
  @Post('proposals/:id/revisions')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse, 'one', 201)
  async revise(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ReviseProposalDto,
  ) {
    return presentProposal(
      await this.publications.revise(access, id, body.version, body.reason),
    );
  }
  @Patch('proposals/:id/general')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse)
  async rename(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: EditGeneralProposalDto,
  ) {
    return presentProposal(
      await this.publications.rename(access, id, body.version, body.title),
    );
  }
  @Get('proposals/:id/pdf')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(ProposalPdfResponse)
  generate(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.pdf.generate(access, id);
  }
}
