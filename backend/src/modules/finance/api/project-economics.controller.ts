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
import { AdwaveEconomicsBreakdown } from '../application/adwave-economics-breakdown';
import { FinanceFacade } from '../application/finance-facade';
import { ProjectEconomicsService } from '../application/project-economics.service';
import {
  AccrualSummaryQueryDto,
  AccrualSummaryResponse,
  BreakdownQueryDto,
  EconomicsBreakdownResponse,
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
    private readonly breakdowns: AdwaveEconomicsBreakdown,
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

  @Get('project-economics/:periodId/breakdown')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Расшифровка ФОТ периода AdWave до сотрудника, роли и месяца',
    description:
      'Сумма до и после изменения, дни, доля, источник ставки и ссылка на исходную часть переноса. Доступ «свои» — только собственные строки; чужой период — NOT_FOUND.',
  })
  @ApiDataResponse(EconomicsBreakdownResponse)
  breakdown(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Query() filter: BreakdownQueryDto,
  ) {
    return this.breakdowns.get(access, periodId, filter);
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
