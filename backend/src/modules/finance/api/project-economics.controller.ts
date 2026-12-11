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
import { FinanceFacade } from '../application/finance-facade';
import { ProjectEconomicsService } from '../application/project-economics.service';
import {
  AccrualSummaryQueryDto,
  AccrualSummaryResponse,
  ProjectEconomicsDetailResponse,
  ProjectEconomicsQueryDto,
  ProjectEconomicsResponse,
} from './dto/project-economics.dto';

/** План и расчётный факт проектов (ADR-29 D7) и сводка начислений для аналитики. */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance')
export class ProjectEconomicsController {
  constructor(
    private readonly economics: ProjectEconomicsService,
    private readonly facade: FinanceFacade,
  ) {}

  @Get('project-economics')
  @RequirePermission(P.PROJECT_FINANCE_READ)
  @ApiOperation({
    summary: 'План и расчётный факт по договорным периодам проектов',
  })
  @ApiDataResponse(ProjectEconomicsResponse, 'page')
  list(
    @CurrentAccess() access: AccessContext,
    @Query() filter: ProjectEconomicsQueryDto,
  ) {
    return this.economics.list(access, filter);
  }

  @Get('project-economics/:periodId')
  @RequirePermission(P.PROJECT_FINANCE_READ)
  @ApiOperation({
    summary:
      'Экономика периода; ФОТ по сотрудникам и оклады — с правом на основания начислений',
  })
  @ApiDataResponse(ProjectEconomicsDetailResponse)
  get(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
  ) {
    return this.economics.get(access, periodId);
  }

  @Get('accrual-summary')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Сводка начислений: месяц × направление × вид × статус',
  })
  @ApiDataResponse(AccrualSummaryResponse, 'page')
  summary(
    @CurrentAccess() access: AccessContext,
    @Query() filter: AccrualSummaryQueryDto,
  ) {
    return this.facade.summary(access, filter);
  }
}
