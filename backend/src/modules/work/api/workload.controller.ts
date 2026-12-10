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
import { AccrualBases } from '../application/accrual-bases';
import { WorkloadQuery } from '../application/workload.query';
import {
  AccrualBasisQueryDto,
  AcceptanceBasisResponse,
  EmployeeWorkloadResponse,
  WorkloadDateDto,
  WorkloadQueryDto,
  WorkloadSummaryResponse,
} from './dto/workload.dto';

/** Загрузка сотрудников и основания начислений (ADR-28 D4, D5). */
@ApiTags('workload')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class WorkloadController {
  constructor(
    private readonly workload: WorkloadQuery,
    private readonly bases: AccrualBases,
  ) {}
  @Get('workload')
  @RequirePermission(P.WORKLOAD_READ)
  @ApiDataResponse(WorkloadSummaryResponse, 'page')
  @ApiOperation({
    summary:
      'Загрузка сотрудников: активные проекты против норматива, предупреждения',
  })
  summary(
    @CurrentAccess() access: AccessContext,
    @Query() query: WorkloadQueryDto,
  ) {
    return this.workload.summary(access, query);
  }
  @Get('workload/employees/:employeeId')
  @RequirePermission(P.WORKLOAD_READ)
  @ApiDataResponse(EmployeeWorkloadResponse)
  @ApiOperation({
    summary:
      'Загрузка сотрудника по проектам и периодам: план, факт, остаток и нормативы',
  })
  employee(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() query: WorkloadDateDto,
  ) {
    return this.workload.employee(access, employeeId, query.date);
  }
  @Get('accrual-bases')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiDataResponse(AcceptanceBasisResponse, 'page')
  @ApiOperation({
    summary:
      'Основания начислений: принятые работы со снимком условий оплаты, без сумм',
  })
  accrualBases(
    @CurrentAccess() access: AccessContext,
    @Query() query: AccrualBasisQueryDto,
  ) {
    return this.bases.list(access, query);
  }
}
