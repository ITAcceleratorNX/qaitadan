import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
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
import { WorkCalendarService } from '../application/work-calendar.service';
import {
  CalendarDayDto,
  CalendarDayResponse,
  CalendarUnconfirmDto,
  CalendarUnconfirmedResponse,
  CalendarYearResponse,
  ConfirmedMonthResponse,
} from './dto/accrual-period.dto';
import {
  ParseBusinessDatePipe,
  ParseMonthPipe,
  ParseYearPipe,
} from './finance-params';

/** Производственный календарь (ADR-29 D3): только исключения и подтверждение месяца. */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/calendar')
export class WorkCalendarController {
  constructor(private readonly calendar: WorkCalendarService) {}

  @Get(':year')
  @RequirePermission(P.FINANCE_CALENDAR_READ)
  @ApiOperation({ summary: 'Месяцы и исключения года' })
  @ApiDataResponse(CalendarYearResponse)
  year(@Param('year', ParseYearPipe) year: number) {
    return this.calendar.year(year);
  }

  @Put('days/:date')
  @RequirePermission(P.FINANCE_CALENDAR_WRITE)
  @ApiOperation({
    summary: 'Исключение дня: праздник или рабочий выходной',
    description:
      'Только пока месяц не подтверждён. Совпадение с обычным графиком снимает исключение.',
  })
  @ApiDataResponse(CalendarDayResponse)
  setDay(
    @CurrentAccess() access: AccessContext,
    @Param('date', ParseBusinessDatePipe) date: string,
    @Body() body: CalendarDayDto,
  ) {
    return this.calendar.setDay(access, date, body);
  }

  @Post('months/:month/confirm')
  @HttpCode(200)
  @RequirePermission(P.FINANCE_CALENDAR_WRITE)
  @ApiOperation({ summary: 'Подтвердить рабочие дни месяца' })
  @ApiDataResponse(ConfirmedMonthResponse)
  confirm(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
  ) {
    return this.calendar.confirmMonth(access, month);
  }

  @Post('months/:month/unconfirm')
  @HttpCode(200)
  @RequirePermission(P.FINANCE_CALENDAR_WRITE)
  @ApiOperation({
    summary: 'Снять подтверждение месяца, пока расчётный месяц открыт',
  })
  @ApiDataResponse(CalendarUnconfirmedResponse)
  unconfirm(
    @Param('month', ParseMonthPipe) month: string,
    @Body() body: CalendarUnconfirmDto,
  ) {
    return this.calendar.unconfirmMonth(month, body.reason);
  }
}
