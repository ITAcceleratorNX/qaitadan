import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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
import { FinanceQuery } from '../application/finance-query';
import { FinancialParametersService } from '../application/financial-parameters.service';
import {
  FinancialParametersDateDto,
  FinancialParametersInputDto,
  FinancialParametersReasonDto,
  UpdateFinancialParametersDto,
} from './dto/financial-parameters.dto';
import {
  AccrualFilterDto,
  AccrualQueryDto,
  ParametersQueryDto,
} from './dto/finance-query.dto';
import {
  AccrualDetailResponse,
  AccrualResponse,
  AccrualRegistryTotalsResponse,
  FinancialParametersResponse,
} from './dto/finance-response.dto';
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance')
export class AccrualsController {
  constructor(
    private readonly query: FinanceQuery,
    private readonly parametersService: FinancialParametersService,
  ) {}
  @Get('accruals')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Начисления в разрешённой области' })
  @ApiDataResponse(AccrualResponse, 'page')
  list(
    @CurrentAccess() access: AccessContext,
    @Query() filter: AccrualQueryDto,
  ) {
    return this.query.accruals(access, filter);
  }
  @Get('accruals/totals')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Итог реестра по тем же фильтрам и области, что и список',
  })
  @ApiDataResponse(AccrualRegistryTotalsResponse)
  totals(
    @CurrentAccess() access: AccessContext,
    @Query() filter: AccrualFilterDto,
  ) {
    return this.query.accrualTotals(access, filter);
  }
  @Get('accruals/:id')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary:
      'Детализация начисления: корректировки; основание, расчёт и история — с правом на основания',
  })
  @ApiDataResponse(AccrualDetailResponse)
  get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.query.accrual(access, id);
  }
  @Get('parameter-sets')
  @RequirePermission(P.FINANCE_PARAMETERS_READ)
  @ApiOperation({ summary: 'Версии плановых финансовых параметров, KZT' })
  @ApiDataResponse(FinancialParametersResponse, 'page')
  parameters(
    @CurrentAccess() access: AccessContext,
    @Query() filter: ParametersQueryDto,
  ) {
    return this.query.parameters(access, filter);
  }

  @Get('parameter-sets/on-date')
  @RequirePermission(P.FINANCE_PARAMETERS_READ)
  @ApiOperation({ summary: 'Финансовый профиль агентства на дату' })
  @ApiDataResponse(FinancialParametersResponse)
  parameterOnDate(
    @CurrentAccess() access: AccessContext,
    @Query() query: FinancialParametersDateDto,
  ) {
    return this.query.parameterOnDate(access, query.date);
  }

  @Get('parameter-sets/:id/history')
  @RequirePermission(P.FINANCE_PARAMETERS_READ)
  @ApiOperation({ summary: 'История версий финансового профиля' })
  @ApiDataResponse(FinancialParametersResponse, 'list')
  parameterHistory(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.query.parameterHistory(access, id);
  }

  @Get('parameter-sets/:id')
  @RequirePermission(P.FINANCE_PARAMETERS_READ)
  @ApiOperation({ summary: 'Финансовый профиль по ID' })
  @ApiDataResponse(FinancialParametersResponse)
  parameter(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.query.parameter(access, id);
  }

  @Post('parameter-sets')
  @RequirePermission(P.FINANCE_PARAMETERS_WRITE)
  @ApiOperation({ summary: 'Создать черновик финансового профиля' })
  @ApiDataResponse(FinancialParametersResponse, 'one', 201)
  createParameter(
    @CurrentAccess() access: AccessContext,
    @Body() body: FinancialParametersInputDto,
  ) {
    const { reason, ...fields } = body;
    return this.parametersService.create(access, fields, reason);
  }

  @Patch('parameter-sets/:id')
  @RequirePermission(P.FINANCE_PARAMETERS_WRITE)
  @ApiOperation({ summary: 'Изменить черновик финансового профиля' })
  @ApiDataResponse(FinancialParametersResponse)
  updateParameter(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateFinancialParametersDto,
  ) {
    const { reason, version, ...fields } = body;
    return this.parametersService.update(access, id, version, fields, reason);
  }

  @Post('parameter-sets/:id/activate')
  @HttpCode(200)
  @RequirePermission(P.FINANCE_PARAMETERS_ACTIVATE)
  @ApiOperation({ summary: 'Активировать финансовый профиль' })
  @ApiDataResponse(FinancialParametersResponse)
  activateParameter(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: FinancialParametersReasonDto,
  ) {
    return this.parametersService.activate(access, id, body.reason);
  }
}
