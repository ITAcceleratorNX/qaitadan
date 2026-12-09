import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { SalesQueries } from '../application/sales-queries';
import { DealsService } from '../application/deals.service';
import { presentDeal } from './deal.presenter';
import {
  CreateDealDto,
  CreateDealWithClientDto,
  DealListQueryDto,
  LoseDealDto,
  ReassignDealDto,
  StageDealDto,
  StageHistoryQueryDto,
  UpdateDealDto,
} from './dto/deal.dto';
import { DealResponse, StageHistoryResponse } from './dto/sales-response.dto';
import {
  ApiErrors,
  ApiDataResponse,
} from '../../../platform/http/api-data-response.decorator';

@ApiTags('deals')
@ApiBearerAuth()
@ApiErrors()
@Controller('deals')
export class DealsController {
  constructor(
    private readonly deals: DealsService,
    private readonly records: SalesQueries,
  ) {}
  @Get()
  @RequirePermission(P.DEAL_AMOUNT_READ)
  @ApiDataResponse(DealResponse, 'page')
  @ApiOperation({
    summary: 'Сделки',
    description:
      'Фильтры карточки выбирают только полные видимые карточки. Порядок — дата создания и id.',
  })
  async list(
    @CurrentAccess() access: AccessContext,
    @Query() query: DealListQueryDto,
  ) {
    const page = await this.records.listDeals(access, query);
    return {
      ...page,
      items: page.items.map((deal) => presentDeal(access, deal)),
    };
  }
  @Get(':id')
  @RequirePermission(P.DEAL_AMOUNT_READ)
  @ApiDataResponse(DealResponse)
  @ApiOperation({ summary: 'Сделка: полная карточка или только сумма' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentDeal(access, await this.records.getDeal(access, id));
  }
  @Get(':id/history')
  @RequirePermission(P.DEAL_READ)
  @ApiDataResponse(StageHistoryResponse, 'cursor')
  @ApiOperation({ summary: 'История этапов сделки, новые первыми' })
  history(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StageHistoryQueryDto,
  ) {
    return this.records.history(access, id, query.after);
  }
  @Post()
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(DealResponse, 'one', 201)
  @ApiOperation({ summary: 'Создать свою сделку' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateDealDto,
  ) {
    return presentDeal(access, await this.deals.create(access, dto));
  }
  @Post('with-client')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(DealResponse, 'one', 201)
  @ApiOperation({
    summary: 'Создать клиента и сделку одной операцией',
    description:
      'Нужно и право на запись клиентов. Ошибка в любой части не оставляет ни клиента, ни сделки.',
  })
  async createWithClient(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateDealWithClientDto,
  ) {
    return presentDeal(
      access,
      await this.deals.createWithClient(access, dto.client, dto.deal),
    );
  }
  @Patch(':id')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(DealResponse)
  @ApiOperation({ summary: 'Изменить свою сделку на 1.1–1.7' })
  async update(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDealDto,
  ) {
    return presentDeal(access, await this.deals.update(access, id, dto));
  }
  @Post(':id/stage')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(DealResponse)
  @ApiOperation({ summary: 'Следующий этап до согласования договора' })
  async stage(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StageDealDto,
  ) {
    return presentDeal(
      access,
      await this.deals.stage(access, id, dto.version, dto.stage, dto.comment),
    );
  }
  @Post(':id/lose')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(DealResponse)
  @ApiOperation({ summary: 'Отказ с причиной на 1.1–1.7' })
  async lose(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LoseDealDto,
  ) {
    return presentDeal(
      access,
      await this.deals.lose(access, id, dto.version, dto.reasonId, dto.comment),
    );
  }
  @Put(':id/responsible')
  @RequirePermission(P.DEAL_REASSIGN)
  @ApiDataResponse(DealResponse)
  @ApiOperation({
    summary: 'Сменить ответственного РОП с проверкой направления',
  })
  async reassign(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReassignDealDto,
  ) {
    return presentDeal(
      access,
      await this.deals.reassign(access, id, dto.version, dto.responsibleUserId),
    );
  }
}
