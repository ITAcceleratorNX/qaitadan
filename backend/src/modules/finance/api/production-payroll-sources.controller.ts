import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
import { CommissionFactsService } from '../application/production-payroll/commission-facts.service';
import { PayrollAdjustmentsService } from '../application/production-payroll/payroll-adjustments.service';
import { SalaryAmountsService } from '../application/production-payroll/salary-amounts.service';
import {
  CancelPayrollAdjustmentDto,
  CommissionFactsDto,
  CommissionFactsResponse,
  PayrollAdjustmentDto,
  ProductionAdjustmentResponse,
  SalaryAmountDto,
  SalaryAmountResponse,
} from './dto/production-payroll-sources.dto';
import { ParseMonthPipe } from './finance-params';

/** Суммы и факты, которые в расчёт Production вносит человек (ТЗ 3.2 §3, §5–6). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll')
export class ProductionPayrollSourcesController {
  constructor(
    private readonly adjustments: PayrollAdjustmentsService,
    private readonly commissions: CommissionFactsService,
    private readonly salaries: SalaryAmountsService,
  ) {}

  @Post('adjustments')
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({
    summary: 'Поправка сотрудника или его начисления в открытом месяце',
  })
  @ApiDataResponse(ProductionAdjustmentResponse, 'one', 201)
  adjust(
    @CurrentAccess() access: AccessContext,
    @Body() body: PayrollAdjustmentDto,
  ) {
    return this.adjustments.create(access, body);
  }

  @Post('adjustments/:id/cancel')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({ summary: 'Снять поправку, пока месяц открыт' })
  @ApiDataResponse(ProductionAdjustmentResponse)
  cancelAdjustment(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CancelPayrollAdjustmentDto,
  ) {
    return this.adjustments.cancel(access, id, body);
  }

  @Get('commissions/:periodId')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({ summary: 'Оплата клиента и база комиссии договора' })
  @ApiDataResponse(CommissionFactsResponse)
  commission(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
  ) {
    return this.commissions.view(access, periodId);
  }

  @Put('commissions/:periodId')
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({ summary: 'Подтвердить оплату клиента и базу комиссии' })
  @ApiDataResponse(CommissionFactsResponse)
  confirmCommission(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() body: CommissionFactsDto,
  ) {
    return this.commissions.confirm(access, periodId, body);
  }

  @Get('salaries/:employeeId/:month')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({ summary: 'Внесённый оклад за неполный месяц' })
  @ApiDataResponse(SalaryAmountResponse)
  salary(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('month', ParseMonthPipe) month: string,
  ) {
    return this.salaries.view(access, employeeId, month);
  }

  @Put('salaries/:employeeId/:month')
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Внести или отменить оклад за неполный месяц',
    description:
      'Действует, когда по правилам направления сумму вносит финансист',
  })
  @ApiDataResponse(SalaryAmountResponse)
  enterSalary(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Param('month', ParseMonthPipe) month: string,
    @Body() body: SalaryAmountDto,
  ) {
    return this.salaries.enter(access, employeeId, month, body);
  }
}
