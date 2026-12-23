import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  StreamableFile,
} from '@nestjs/common';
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
import { AdwaveAccrualReport } from '../application/adwave-accrual-report';
import { AdwaveProjectReport } from '../application/adwave-project-report';
import { AdwaveReportExport } from '../application/adwave-report-export';
import {
  AccrualReportEmployeeResponse,
  AccrualReportExportQueryDto,
  AccrualReportQueryDto,
  AccrualReportRowResponse,
  AccrualReportRowsQueryDto,
  AccrualReportSummaryResponse,
  AccrualReportVersionQueryDto,
  ProjectMetricParams,
  ProjectMetricResponse,
  ProjectReportExportQueryDto,
  ProjectReportPeriodResponse,
  ProjectReportQueryDto,
  ProjectReportRowResponse,
  ProjectReportRowsQueryDto,
  ProjectReportSummaryResponse,
  ProjectReportVersionQueryDto,
} from './dto/adwave-report.dto';

const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const FILE = {
  description: 'Файл XLSX',
  content: { [XLSX]: { schema: { type: 'string', format: 'binary' } } },
} as const;
const send = (file: { content: Uint8Array; fileName: string }) =>
  new StreamableFile(Buffer.from(file.content), {
    type: XLSX,
    disposition: `attachment; filename="${file.fileName}"`,
  });

/**
 * Финансовый отчёт AdWave в управленческой аналитике (ТЗ 2.7). Маршрут открывает право на
 * обзор, а право на сами суммы — `project.finance.read` или `accrual.basis.read` — и
 * направление проверяет сервис до расчёта итогов.
 */
@ApiTags('analytics')
@ApiBearerAuth()
@ApiErrors()
@Controller('analytics/adwave-finance')
export class AdwaveReportController {
  constructor(
    private readonly projects: AdwaveProjectReport,
    private readonly accruals: AdwaveAccrualReport,
    private readonly exports: AdwaveReportExport,
  ) {}

  @Get('projects/summary')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Экономика проектов AdWave: итоги, охват, план и факт, версия',
  })
  @ApiDataResponse(ProjectReportSummaryResponse)
  projectSummary(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProjectReportQueryDto,
  ) {
    return this.projects.summary(access, query);
  }

  @Get('projects')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({ summary: 'Экономика проектов AdWave: договорные периоды' })
  @ApiDataResponse(ProjectReportRowResponse, 'page')
  projectRows(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProjectReportRowsQueryDto,
  ) {
    return this.projects.rows(access, query, query);
  }

  @Get('projects/export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({ summary: 'Выгрузить экономику проектов AdWave в Excel' })
  @ApiProduces(XLSX)
  @ApiOkResponse(FILE)
  async projectExport(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProjectReportExportQueryDto,
  ) {
    return send(await this.exports.projectsXlsx(access, query));
  }

  @Get('projects/metrics/:metric')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Состав показателя: вошедшие и исключённые периоды с причинами',
  })
  @ApiDataResponse(ProjectMetricResponse)
  projectMetric(
    @CurrentAccess() access: AccessContext,
    @Param() { metric }: ProjectMetricParams,
    @Query() query: ProjectReportVersionQueryDto,
  ) {
    return this.projects.metric(access, query, metric);
  }

  @Get('projects/:periodId')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Период отчёта: статьи затрат, план, версии источников и правки',
  })
  @ApiDataResponse(ProjectReportPeriodResponse)
  projectPeriod(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Query() query: ProjectReportVersionQueryDto,
  ) {
    return this.projects.period(access, query, periodId);
  }

  @Get('accruals/summary')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({ summary: 'Начисления AdWave за месяц: итоги и версия' })
  @ApiDataResponse(AccrualReportSummaryResponse)
  accrualSummary(
    @CurrentAccess() access: AccessContext,
    @Query() query: AccrualReportQueryDto,
  ) {
    return this.accruals.summary(access, query);
  }

  @Get('accruals')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({ summary: 'Начисления AdWave за месяц: сотрудники' })
  @ApiDataResponse(AccrualReportRowResponse, 'page')
  accrualRows(
    @CurrentAccess() access: AccessContext,
    @Query() query: AccrualReportRowsQueryDto,
  ) {
    return this.accruals.rows(access, query, query);
  }

  @Get('accruals/export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({ summary: 'Выгрузить начисления AdWave в Excel' })
  @ApiProduces(XLSX)
  @ApiOkResponse(FILE)
  async accrualExport(
    @CurrentAccess() access: AccessContext,
    @Query() query: AccrualReportExportQueryDto,
  ) {
    return send(await this.exports.accrualsXlsx(access, query));
  }

  @Get('accruals/:employeeId')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Начисления сотрудника: проекты, роли, компоненты и переносы',
  })
  @ApiDataResponse(AccrualReportEmployeeResponse)
  accrualEmployee(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() query: AccrualReportVersionQueryDto,
  ) {
    return this.accruals.employee(access, query, employeeId);
  }
}
