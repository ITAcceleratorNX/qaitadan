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
import { PayrollRegistryQuery } from '../application/production-payroll/payroll-registry-query';
import { ProductionPayrollLineResponse } from './dto/production-payroll-line.dto';
import {
  PayrollLinesQueryDto,
  PayrollRecipientResponse,
  PayrollRegistryFilterDto,
  PayrollRegistryOptionsResponse,
  PayrollRegistryQueryDto,
  PayrollRegistryTotalsResponse,
} from './dto/production-payroll-registry.dto';

/**
 * Реестр начислений Production (ТЗ 3.2 §6–7). Всё читается из одной версии расчёта: страницы,
 * итоги и расшифровка не расходятся, даже если месяц в это время пересчитали.
 */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll/runs/:id')
export class ProductionPayrollRegistryController {
  constructor(private readonly registry: PayrollRegistryQuery) {}

  @Get('recipients')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Реестр начислений: одна строка на получателя',
    description:
      'Суммы по видам, число строк в каждом состоянии и разница с прежней версией. С фильтром по проекту — только его составляющие.',
  })
  @ApiDataResponse(PayrollRecipientResponse, 'page')
  recipients(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PayrollRegistryQueryDto,
  ) {
    return this.registry.recipients(access, id, query);
  }

  @Get('totals')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Итоги по всей выборке реестра',
    description:
      'Те же фильтры, что у реестра. Сотрудники и партнёры — отдельно; рядом число строк, которые в сумму не вошли.',
  })
  @ApiDataResponse(PayrollRegistryTotalsResponse)
  totals(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PayrollRegistryFilterDto,
  ) {
    return this.registry.totals(access, id, query);
  }

  @Get('options')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Проекты и получатели версии для фильтров' })
  @ApiDataResponse(PayrollRegistryOptionsResponse)
  options(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.registry.options(access, id);
  }

  @Get('lines')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Расшифровка: строки версии с основаниями',
    description:
      'Входные значения, формула, причина пропуска, прежняя сумма и ссылки, доступные пользователю. removed=true — строки прежней версии, которых в этой уже нет.',
  })
  @ApiDataResponse(ProductionPayrollLineResponse, 'page')
  lines(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PayrollLinesQueryDto,
  ) {
    return this.registry.lines(access, id, query);
  }
}
