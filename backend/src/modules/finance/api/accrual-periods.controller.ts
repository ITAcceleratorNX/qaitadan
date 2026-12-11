import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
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
import { PageQueryDto } from '../../../platform/http/page';
import { VersionDto } from '../../../platform/http/version.dto';
import { AccrualAdjustmentsService } from '../application/accrual-adjustments.service';
import { AccrualBasisService } from '../application/accrual-basis.service';
import { AccrualPeriodsService } from '../application/accrual-periods.service';
import { FinanceQuery } from '../application/finance-query';
import {
  AccrualPeriodResponse,
  AdjustmentDto,
  BasisConfirmationDto,
  MonthCalculationResponse,
  PeriodReasonDto,
} from './dto/accrual-period.dto';
import { AccrualDetailResponse } from './dto/finance-response.dto';
import { ParseMonthPipe } from './finance-params';

/** Расчётные месяцы начислений (ADR-29 D4–D5). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance')
export class AccrualPeriodsController {
  constructor(
    private readonly periods: AccrualPeriodsService,
    private readonly basis: AccrualBasisService,
    private readonly adjustments: AccrualAdjustmentsService,
    private readonly query: FinanceQuery,
  ) {}

  @Get('accrual-periods')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Расчётные месяцы; итоги строк — в разрешённой области',
  })
  @ApiDataResponse(AccrualPeriodResponse, 'page')
  list(@CurrentAccess() access: AccessContext, @Query() page: PageQueryDto) {
    return this.query.periods(access, page);
  }

  @Get('accrual-periods/:month')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Расчётный месяц: итоги по видам и блокеры' })
  @ApiDataResponse(AccrualPeriodResponse)
  get(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
  ) {
    return this.query.period(access, month);
  }

  @Post('accrual-periods/:month/preview')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Предпросмотр расчёта окладов и проектных ставок без записи',
  })
  @ApiDataResponse(MonthCalculationResponse)
  preview(@Param('month', ParseMonthPipe) month: string) {
    return this.periods.preview(month);
  }

  @Post('accrual-periods/:month/calculate')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary:
      'Расчёт месяца: создаёт и пересчитывает черновики, повтор безопасен',
  })
  @ApiDataResponse(MonthCalculationResponse)
  calculate(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
  ) {
    return this.periods.calculate(access, month);
  }

  @Post('accrual-periods/:month/confirm')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_APPROVE)
  @ApiOperation({
    summary: 'Подтвердить месяц: после его окончания, без блокеров',
  })
  @ApiDataResponse(AccrualPeriodResponse)
  confirm(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
    @Body() body: VersionDto,
  ) {
    return this.periods.confirm(access, month, body.version);
  }

  @Post('accrual-periods/:month/reopen')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_APPROVE)
  @ApiOperation({ summary: 'Вернуть подтверждённый месяц в работу с причиной' })
  @ApiDataResponse(AccrualPeriodResponse)
  reopen(
    @Param('month', ParseMonthPipe) month: string,
    @Body() body: PeriodReasonDto,
  ) {
    return this.periods.reopen(month, body.version, body.reason);
  }

  @Post('accrual-periods/:month/close')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_PERIOD_CLOSE)
  @ApiOperation({ summary: 'Закрыть подтверждённый месяц окончательно' })
  @ApiDataResponse(AccrualPeriodResponse)
  close(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
    @Body() body: VersionDto,
  ) {
    return this.periods.close(access, month, body.version);
  }

  @Post('accruals/:id/confirm-basis')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_APPROVE)
  @ApiOperation({ summary: 'Подтвердить основание проектной ставки' })
  @ApiDataResponse(AccrualDetailResponse)
  async confirmBasis(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: BasisConfirmationDto,
  ) {
    await this.basis.confirm(access, id, body.version, body.comment);
    return this.query.accrual(access, id);
  }

  @Post('accruals/:id/adjustments')
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({
    summary:
      'Корректировка подтверждённого начисления: черновик текущего открытого месяца',
  })
  @ApiDataResponse(AccrualDetailResponse, 'one', 201)
  async adjust(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AdjustmentDto,
  ) {
    await this.adjustments.adjust(access, id, body);
    return this.query.accrual(access, id);
  }
}
