import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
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
import { AccrualQueryDto, ParametersQueryDto } from './dto/finance-query.dto';
import {
  AccrualResponse,
  FinancialParametersResponse,
} from './dto/finance-response.dto';
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance')
export class AccrualsController {
  constructor(private readonly query: FinanceQuery) {}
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
  @Get('accruals/:id')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Начисление; основание отдельным набором полей' })
  @ApiDataResponse(AccrualResponse)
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
}
