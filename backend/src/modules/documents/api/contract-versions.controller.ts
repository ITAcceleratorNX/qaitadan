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
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { PageQueryDto } from '../../../platform/http/page';
import { VersionDto } from '../../../platform/http/version.dto';
import { ApproveContractUseCase } from '../application/approve-contract.use-case';
import { ContractQueries } from '../application/contract-queries';
import { ContractVersionsService } from '../application/contract-versions.service';
import { presentVersion } from './contract.presenter';
import {
  ContractDecisionDto,
  ReplaceContractVersionDto,
} from './dto/contract.dto';
import {
  ContractApprovalResponse,
  ContractVersionResponse,
} from './dto/contract-response.dto';

@ApiTags('contract-versions')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ContractVersionsController {
  constructor(
    private readonly queries: ContractQueries,
    private readonly versions: ContractVersionsService,
    private readonly approve: ApproveContractUseCase,
  ) {}
  @Get('contracts/:id/versions')
  @RequirePermission(P.CONTRACT_SCOPE_READ)
  @ApiDataResponse(ContractVersionResponse, 'page')
  @ApiOperation({ summary: 'История версий договора' })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    const result = await this.queries.versions(access, id, page);
    return {
      ...result,
      items: result.items.map((row) => presentVersion(access, row)),
    };
  }
  @Get('contract-versions/:id')
  @RequirePermission(P.CONTRACT_SCOPE_READ)
  @ApiDataResponse(ContractVersionResponse)
  @ApiOperation({ summary: 'Зафиксированные условия и объёмы версии' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentVersion(access, await this.queries.version(access, id));
  }
  @Post('contracts/:id/versions')
  @RequirePermission(P.CONTRACT_WRITE)
  @ApiDataResponse(ContractVersionResponse, 'one', 201)
  @ApiOperation({
    summary:
      'Создать новую версию после решения по прежней; version — договора',
  })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentVersion(
      access,
      await this.versions.create(access, id, dto.version),
    );
  }
  @Put('contract-versions/:id')
  @RequirePermission(P.CONTRACT_WRITE)
  @ApiDataResponse(ContractVersionResponse)
  @ApiOperation({
    summary: 'Полностью заменить содержимое черновика, не меняя исходное КП',
  })
  async replace(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceContractVersionDto,
  ) {
    const { version, ...fields } = dto;
    return presentVersion(
      access,
      await this.versions.replace(access, id, version, fields),
    );
  }
  @Post('contract-versions/:id/submit')
  @HttpCode(200)
  @RequirePermission(P.CONTRACT_WRITE)
  @ApiDataResponse(ContractVersionResponse)
  @ApiOperation({
    summary: 'Передать версию на согласование и зафиксировать содержимое',
  })
  async submit(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentVersion(
      access,
      await this.versions.submit(access, id, dto.version),
    );
  }
  @Post('contract-versions/:id/approvals')
  @HttpCode(200)
  @RequirePermission(P.CONTRACT_APPROVE)
  @ApiDataResponse(ContractVersionResponse)
  @ApiOperation({
    summary: 'CEO или опер. директор: согласовать или отклонить версию',
  })
  async decide(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ContractDecisionDto,
  ) {
    return presentVersion(access, await this.approve.execute(access, id, dto));
  }
  @Get('contract-versions/:id/approvals')
  @RequirePermission(P.CONTRACT_READ)
  @ApiDataResponse(ContractApprovalResponse, 'page')
  @ApiOperation({
    summary: 'Решения по версии: кто, когда и с каким комментарием',
  })
  approvals(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.queries.approvals(access, id, page);
  }
}
