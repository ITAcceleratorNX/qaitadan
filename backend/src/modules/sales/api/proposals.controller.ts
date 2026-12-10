import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import { PageQueryDto } from '../../../platform/http/page';
import { VersionDto } from '../../../platform/http/version.dto';
import { SalesQueries } from '../application/sales-queries';
import { ProposalsService } from '../application/proposals.service';
import { presentProposal } from './deal.presenter';
import { CreateProposalDto, ReplaceProposalDto } from './dto/proposal.dto';
import { ProposalResponse } from './dto/proposal-response.dto';
import {
  CalculatedProposalDto,
  ConfirmProposalDto,
} from './dto/calculated-proposal.dto';
import { ProposalPreviewResponse } from './dto/proposal-preview.dto';
import {
  ApiErrors,
  ApiDataResponse,
} from '../../../platform/http/api-data-response.decorator';

@ApiTags('proposals')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProposalsController {
  constructor(
    private readonly service: ProposalsService,
    private readonly records: SalesQueries,
  ) {}
  @Get('deals/:dealId/proposals')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(ProposalResponse, 'page')
  @ApiOperation({ summary: 'Версии КП своей или доступной сделки' })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ) {
    const page = await this.records.listProposals(access, id, query);
    return { ...page, items: page.items.map(presentProposal) };
  }
  @Get('proposals/:id')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(ProposalResponse)
  @ApiOperation({ summary: 'Зафиксированная версия или черновик КП' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentProposal(await this.records.getProposal(access, id));
  }
  @Post('deals/:dealId/proposals')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse, 'one', 201)
  @ApiOperation({ summary: 'Создать очередную версию КП' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) id: string,
    @Body() dto: CreateProposalDto,
  ) {
    return presentProposal(await this.service.create(access, id, dto));
  }
  @Get('proposals/:id/preview')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(ProposalPreviewResponse)
  @ApiOperation({ summary: 'Клиентский просмотр КП без внутренней экономики' })
  preview(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.preview(access, id);
  }
  @Put('proposals/:id')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse)
  @ApiOperation({ summary: 'Заменить содержимое черновика КП' })
  async replace(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceProposalDto,
  ) {
    const { version, ...fields } = dto;
    return presentProposal(
      await this.service.update(access, id, version, fields),
    );
  }
  @Post('deals/:dealId/proposals/from-calculation')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse, 'one', 201)
  @ApiOperation({ summary: 'Создать КП из зафиксированной версии расчёта' })
  async fromCalculation(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body() dto: CalculatedProposalDto,
  ) {
    return presentProposal(
      await this.service.createFromCalculation(access, dealId, dto),
    );
  }
  @Post('proposals/:id/send')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse)
  @ApiOperation({ summary: 'Зафиксировать отправленное КП' })
  async send(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentProposal(await this.service.send(access, id, dto.version));
  }
  @Post('proposals/:id/approve')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse)
  @ApiOperation({
    summary: 'Согласовать КП с клиентом и сохранить его сумму в сделке',
  })
  async approve(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentProposal(await this.service.approve(access, id, dto.version));
  }
  @Post('proposals/:id/reject')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse)
  @ApiOperation({ summary: 'Зафиксировать отказ по отправленной версии КП' })
  async reject(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentProposal(await this.service.reject(access, id, dto.version));
  }
  @Post('proposals/:id/confirm')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(ProposalResponse)
  @ApiOperation({
    summary: 'Подтвердить клиентом финальную версию КП на этапе 1.7',
  })
  async confirm(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmProposalDto,
  ) {
    return presentProposal(
      await this.service.approve(access, id, dto.version, dto),
    );
  }
}
