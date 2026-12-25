import {
  Body,
  Controller,
  Get,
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
import { PayrollMonthStateQuery } from '../application/production-payroll/payroll-month-state-query';
import { PayrollRunsQuery } from '../application/production-payroll/payroll-runs-query';
import { PayrollRunsService } from '../application/production-payroll/payroll-runs.service';
import {
  PayrollDirectionQueryDto,
  PayrollMonthStateResponse,
  PayrollRunRequestDto,
  ProductionPayrollRunResponse,
} from './dto/production-payroll.dto';
import { PayrollRunsQueryDto } from './dto/production-payroll-registry.dto';
import { ParseMonthPipe } from './finance-params';

/** Расчёт зарплаты Production (ТЗ 3.2 §6): запуск месяца и его версии. */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll')
export class ProductionPayrollController {
  constructor(
    private readonly runs: PayrollRunsService,
    private readonly query: PayrollRunsQuery,
    private readonly state: PayrollMonthStateQuery,
  ) {}

  @Get('months/:month')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Состояние расчёта месяца',
    description:
      'Действующая версия, время последнего успешного обновления, сбой и ожидающие правки. Причины правок — с правом на основания.',
  })
  @ApiDataResponse(PayrollMonthStateResponse)
  month(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
    @Query() { directionId }: PayrollDirectionQueryDto,
  ) {
    return this.state.view(access, directionId, month);
  }

  @Post('runs')
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Рассчитать или пересчитать месяц направления',
    description:
      'Оклады, проектные ставки, сдельные работы, комиссии и поправки. Вместе с месяцем обновляются остальные открытые месяцы направления, у которых есть расчёт. Результат не изменился — возвращается прежняя версия с новым временем проверки. Подтверждённый или закрытый месяц — ACCRUAL_PERIOD_CLOSED.',
  })
  @ApiDataResponse(ProductionPayrollRunResponse, 'one', 201)
  async calculate(
    @CurrentAccess() access: AccessContext,
    @Body() body: PayrollRunRequestDto,
  ) {
    return this.query.run(access, await this.runs.calculate(access, body));
  }

  @Get('runs')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Версии расчёта месяца, новые сверху' })
  @ApiDataResponse(ProductionPayrollRunResponse, 'page')
  versions(
    @CurrentAccess() access: AccessContext,
    @Query() query: PayrollRunsQueryDto,
  ) {
    return this.query.list(access, query);
  }

  @Get('runs/:id')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Версия расчёта' })
  @ApiDataResponse(ProductionPayrollRunResponse)
  run(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.query.run(access, id);
  }
}
