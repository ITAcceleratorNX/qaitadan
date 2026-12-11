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
import { PageQueryDto } from '../../../platform/http/page';
import { FinanceQuery } from '../application/finance-query';
import { EmployeeAccrualGroupResponse } from './dto/finance-response.dto';

/** Вкладка «Начисления» карточки сотрудника (ТЗ финансов §9). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('employees')
export class EmployeeAccrualsController {
  constructor(private readonly query: FinanceQuery) {}

  @Get(':employeeId/accruals')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary:
      'Начисления сотрудника по месяцам, проектам, видам и статусам; со своей областью — только свои',
  })
  @ApiDataResponse(EmployeeAccrualGroupResponse, 'page')
  list(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() page: PageQueryDto,
  ) {
    return this.query.employeeAccruals(access, employeeId, page);
  }
}
