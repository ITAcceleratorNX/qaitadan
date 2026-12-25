import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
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
import { ConsolidatedAccruals } from '../application/consolidated/consolidated-accruals';
import { ConsolidatedExport } from '../application/consolidated/consolidated-export';
import { ConsolidatedProjects } from '../application/consolidated/consolidated-projects';
import {
  ConsolidatedAccrualRowResponse,
  ConsolidatedAccrualsExportQueryDto,
  ConsolidatedAccrualsQueryDto,
  ConsolidatedAccrualsRowsQueryDto,
  ConsolidatedAccrualsSummaryResponse,
  ConsolidatedBasisParams,
  ConsolidatedBasisResponse,
  ConsolidatedMetricParams,
  ConsolidatedMetricResponse,
  ConsolidatedProjectRowResponse,
  ConsolidatedProjectsExportQueryDto,
  ConsolidatedProjectsQueryDto,
  ConsolidatedProjectsRowsQueryDto,
  ConsolidatedProjectsSummaryResponse,
  ConsolidatedProjectsVersionQueryDto,
  ConsolidatedRecipientQueryDto,
  ConsolidatedRecipientResponse,
} from './dto/consolidated-report.dto';
import { XLSX, XLSX_FILE, sendXlsx } from './xlsx-response';

/**
 * Сводная финансовая аналитика AdWave и Production (ТЗ 4.1). Маршрут открывает право на
 * аналитику; право на суммы каждого направления проверяет сервис до расчёта итогов.
 */
@ApiTags('analytics')
@ApiBearerAuth()
@ApiErrors()
@Controller('analytics/consolidated-finance')
export class ConsolidatedReportController {
  constructor(
    private readonly projects: ConsolidatedProjects,
    private readonly accruals: ConsolidatedAccruals,
    private readonly exports: ConsolidatedExport,
  ) {}

  @Get('projects/summary')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Сводная экономика: итоги вместе и по направлениям, охват, версия',
  })
  @ApiDataResponse(ConsolidatedProjectsSummaryResponse)
  projectSummary(
    @CurrentAccess() access: AccessContext,
    @Query() query: ConsolidatedProjectsQueryDto,
  ) {
    return this.projects.summary(access, query);
  }

  @Get('projects')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({ summary: 'Сводная экономика: договорные периоды' })
  @ApiDataResponse(ConsolidatedProjectRowResponse, 'page')
  projectRows(
    @CurrentAccess() access: AccessContext,
    @Query() query: ConsolidatedProjectsRowsQueryDto,
  ) {
    return this.projects.rows(access, query, query);
  }

  @Get('projects/export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({ summary: 'Выгрузить сводную экономику в Excel' })
  @ApiProduces(XLSX)
  @ApiOkResponse(XLSX_FILE)
  async projectExport(
    @CurrentAccess() access: AccessContext,
    @Query() query: ConsolidatedProjectsExportQueryDto,
  ) {
    return sendXlsx(await this.exports.projectsXlsx(access, query));
  }

  @Get('projects/metrics/:metric')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Состав показателя: вошедшие и исключённые периоды с причинами',
  })
  @ApiDataResponse(ConsolidatedMetricResponse)
  projectMetric(
    @CurrentAccess() access: AccessContext,
    @Param() { metric }: ConsolidatedMetricParams,
    @Query() query: ConsolidatedProjectsVersionQueryDto,
  ) {
    return this.projects.metric(access, query, metric);
  }

  @Get('projects/:periodId/metrics/:metric')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Состав суммы периода: статьи и основания до округления',
  })
  @ApiDataResponse(ConsolidatedBasisResponse)
  projectBasis(
    @CurrentAccess() access: AccessContext,
    @Param() { periodId, metric }: ConsolidatedBasisParams,
    @Query() query: ConsolidatedProjectsVersionQueryDto,
  ) {
    return this.projects.basis(access, query, metric, periodId);
  }

  @Get('accruals/summary')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Сводные начисления месяца: итоги, ведомости и версия',
  })
  @ApiDataResponse(ConsolidatedAccrualsSummaryResponse)
  accrualSummary(
    @CurrentAccess() access: AccessContext,
    @Query() query: ConsolidatedAccrualsQueryDto,
  ) {
    return this.accruals.summary(access, query);
  }

  @Get('accruals')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Сводные начисления месяца: сотрудники или партнёры',
  })
  @ApiDataResponse(ConsolidatedAccrualRowResponse, 'page')
  accrualRows(
    @CurrentAccess() access: AccessContext,
    @Query() query: ConsolidatedAccrualsRowsQueryDto,
  ) {
    return this.accruals.rows(access, query, query);
  }

  @Get('accruals/export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({ summary: 'Выгрузить сводные начисления в Excel' })
  @ApiProduces(XLSX)
  @ApiOkResponse(XLSX_FILE)
  async accrualExport(
    @CurrentAccess() access: AccessContext,
    @Query() query: ConsolidatedAccrualsExportQueryDto,
  ) {
    return sendXlsx(await this.exports.accrualsXlsx(access, query));
  }

  @Get('accruals/:employeeId')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Получатель за месяц: части начислений со ссылками на источник',
  })
  @ApiDataResponse(ConsolidatedRecipientResponse)
  accrualRecipient(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() query: ConsolidatedRecipientQueryDto,
  ) {
    return this.accruals.recipient(access, query, employeeId);
  }
}
