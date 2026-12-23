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
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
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
import { IsBusinessDate } from '../../../platform/time/is-business-date.decorator';
import { AdwavePayAdjustmentsService } from '../application/adwave-pay-adjustments.service';
import { AdwavePayrollRefreshQuery } from '../application/adwave-payroll-refresh-query';
import { AdwavePayrollRefresher } from '../application/adwave-payroll-refresher';
import { AdwavePayrollQuery } from '../application/adwave-payroll-query';
import { AdwavePayrollService } from '../application/adwave-payroll.service';
import {
  AdwaveAdjustmentDto,
  AdwaveOpeningBalanceDto,
  PayrollEmployeesQueryDto,
  PayrollMonthQueryDto,
  PayrollRefreshQueryDto,
  PayrollRunDto,
} from './dto/adwave-payroll.dto';
import {
  AdwaveAdjustmentCreatedResponse,
  AdwaveAdjustmentRowResponse,
  AdwaveOpeningBalanceResponse,
  PayrollCheckResponse,
  PayrollEmployeeDetailResponse,
  PayrollEmployeeRowResponse,
  PayrollMonthResponse,
  PayrollRefreshResponse,
  PayrollRunResponse,
} from './dto/adwave-payroll-response.dto';

class MonthParam {
  @ApiProperty({ format: 'date', description: 'Любой день месяца' })
  @IsBusinessDate()
  month!: string;
}

/**
 * Предварительный расчёт зарплаты AdWave (ТЗ 2.2). Права раздельные: чтение свода —
 * accrual.basis.read, проверка и запуск — accrual.calculate, поправки — accrual.adjust.
 */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('adwave-payroll')
export class AdwavePayrollController {
  constructor(
    private readonly payroll: AdwavePayrollService,
    private readonly query: AdwavePayrollQuery,
    private readonly adjustments: AdwavePayAdjustmentsService,
    private readonly refreshes: AdwavePayrollRefreshQuery,
    private readonly refresher: AdwavePayrollRefresher,
  ) {}

  @Get('check')
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Проверить данные месяца',
    description:
      'Пропуски со ссылкой на запись и действием. Начисления не меняются.',
  })
  @ApiDataResponse(PayrollCheckResponse)
  check(
    @CurrentAccess() access: AccessContext,
    @Query() query: PayrollMonthQueryDto,
  ) {
    return this.payroll.check(access, query);
  }

  @Post('runs')
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Рассчитать или пересчитать месяц',
    description:
      'Создаёт черновик; пересчёт заменяет действующий черновик целиком (expectedVersion). Тот же idempotencyKey возвращает прежний запуск. Подтверждённый или закрытый месяц — ADWAVE_PAYROLL_MONTH_LOCKED.',
  })
  @ApiDataResponse(PayrollRunResponse, 'one', 201)
  run(@CurrentAccess() access: AccessContext, @Body() body: PayrollRunDto) {
    return this.payroll.run(access, body);
  }

  @Get('months/:month')
  @ApiParam({ name: 'month', type: String, format: 'date' })
  @ApiQuery({ name: 'directionId', required: false, type: String })
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({ summary: 'Действующий черновик месяца и история запусков' })
  @ApiDataResponse(PayrollMonthResponse)
  month(
    @CurrentAccess() access: AccessContext,
    @Param() { month }: MonthParam,
    @Query('directionId') directionId?: string,
  ) {
    return this.query.month(access, month, directionId);
  }

  @Get('refresh')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Состояние автоматического обновления месяца',
    description:
      'Ход обновления, версии источников, время последнего успеха, число затронутых сотрудников и причины. При доступе «свои» — только состояние.',
  })
  @ApiDataResponse(PayrollRefreshResponse)
  refreshStatus(
    @CurrentAccess() access: AccessContext,
    @Query() query: PayrollRefreshQueryDto,
  ) {
    return this.refreshes.status(access, query.month, query.directionId);
  }

  @Post('refresh/retry')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Повторить обновление после сбоя',
    description:
      'Тот же ключ операции: повтор не создаёт второго расчёта. Возвращает состояние после попытки.',
  })
  @ApiDataResponse(PayrollRefreshResponse)
  async retryRefresh(
    @CurrentAccess() access: AccessContext,
    @Body() body: PayrollRefreshQueryDto,
  ) {
    await this.refresher.retry(access, body);
    return this.refreshes.status(access, body.month, body.directionId);
  }

  @Get('runs/:id/employees')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Свод запуска: строка на сотрудника',
    description: 'Фильтры меняют отображение, а не состав расчёта.',
  })
  @ApiDataResponse(PayrollEmployeeRowResponse, 'page')
  employees(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PayrollEmployeesQueryDto,
  ) {
    return this.query.employees(access, id, query, query);
  }

  @Get('runs/:id/employees/:employeeId')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Расшифровка сотрудника: компоненты, формулы, части и поправки',
  })
  @ApiDataResponse(PayrollEmployeeDetailResponse)
  employee(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
  ) {
    return this.query.employee(access, id, employeeId);
  }

  @Get('adjustments')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({ summary: 'Поправки и штрафы месяца' })
  @ApiDataResponse(AdwaveAdjustmentRowResponse, 'list')
  adjustmentsOfMonth(
    @CurrentAccess() access: AccessContext,
    @Query() query: PayrollMonthQueryDto,
  ) {
    return this.adjustments.list(access, query.month, query.directionId);
  }

  @Post('adjustments')
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({
    summary: 'Поправка, штраф или перенос между сотрудниками',
    description:
      'Запись не меняется: отмена — встречной поправкой. Открытый месяц обновится автоматически.',
  })
  @ApiDataResponse(AdwaveAdjustmentCreatedResponse, 'one', 201)
  createAdjustment(
    @CurrentAccess() access: AccessContext,
    @Body() body: AdwaveAdjustmentDto,
  ) {
    return this.adjustments.create(access, body);
  }

  @Put('opening-balances')
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({
    summary: 'Входящий остаток прежнего реестра на месяц',
    description: '0 — подтверждённый ноль. Источник обязателен.',
  })
  @ApiDataResponse(AdwaveOpeningBalanceResponse)
  saveOpeningBalance(
    @CurrentAccess() access: AccessContext,
    @Body() body: AdwaveOpeningBalanceDto,
  ) {
    return this.adjustments.saveOpeningBalance(access, body);
  }
}
