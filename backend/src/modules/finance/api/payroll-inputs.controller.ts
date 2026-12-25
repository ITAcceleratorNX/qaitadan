import { Controller, Get, Query } from '@nestjs/common';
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
import { PayrollInputsQuery } from '../application/payroll-inputs-query';
import {
  EmployeePayrollInputResponse,
  EmployeePayrollInputsQueryDto,
  PayrollInputResponse,
  PayrollInputsQueryDto,
} from './dto/payroll-inputs.dto';
import { presentEmployeeInput, presentInput } from './payroll-inputs.presenter';

/** Входные данные расчёта Production. Только чтение: начислений эти методы не создают. */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/payroll-inputs')
export class PayrollInputsController {
  constructor(private readonly query: PayrollInputsQuery) {}

  @Get()
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary:
      'Участия в проектах направления: условия по отрезкам, объёмы, процент и готовность',
  })
  @ApiDataResponse(PayrollInputResponse, 'page')
  async assignments(
    @CurrentAccess() access: AccessContext,
    @Query() query: PayrollInputsQueryDto,
  ) {
    const page = await this.query.assignments(access, query);
    return { ...page, items: page.items.map(presentInput) };
  }

  @Get('employees')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Оклад и комиссия сотрудников направления: один раз на человека',
  })
  @ApiDataResponse(EmployeePayrollInputResponse, 'page')
  async employees(
    @CurrentAccess() access: AccessContext,
    @Query() query: EmployeePayrollInputsQueryDto,
  ) {
    const page = await this.query.employees(access, query);
    return { ...page, items: page.items.map(presentEmployeeInput) };
  }
}
