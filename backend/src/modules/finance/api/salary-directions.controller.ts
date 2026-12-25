import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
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
import { SalaryDirectionsService } from '../application/payroll-statement/salary-directions.service';
import {
  SalaryDirectionDto,
  SalaryDirectionsResponse,
} from './dto/salary-direction.dto';

/** Чья ведомость учитывает общий оклад сотрудника (ТЗ 3.3 §2, ADR-37 п. 3). */
@ApiTags('employees')
@ApiBearerAuth()
@ApiErrors()
@Controller('employees/:employeeId/salary-directions')
export class SalaryDirectionsController {
  constructor(private readonly directions: SalaryDirectionsService) {}

  @Get()
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'Направление, в чьей ведомости учитывается общий оклад',
  })
  @ApiDataResponse(SalaryDirectionsResponse)
  view(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
  ) {
    return this.directions.view(access, employeeId);
  }

  @Post()
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Выбрать направление для общего оклада с начала месяца',
    description:
      'Прежние записи остаются. За месяц, где оклад уже в утверждённой ведомости, выбор не меняется: 409 SALARY_DIRECTION_MONTH_LOCKED.',
  })
  @ApiDataResponse(SalaryDirectionsResponse, 'one', 201)
  choose(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Body() body: SalaryDirectionDto,
  ) {
    return this.directions.choose(access, employeeId, body);
  }
}
