import { Controller, Get, Param, Query } from '@nestjs/common';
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
import { ProductionReport } from '../application/production-report';
import { ProductionReportExport } from '../application/production-report-export';
import {
  ProductionMetricParams,
  ProductionMetricResponse,
  ProductionReportExportQueryDto,
  ProductionReportQueryDto,
  ProductionReportRowResponse,
  ProductionReportRowsQueryDto,
  ProductionReportSummaryResponse,
  ProductionReportVersionQueryDto,
} from './dto/production-report.dto';
import { XLSX, XLSX_FILE, sendXlsx } from './xlsx-response';

/**
 * Сводный отчёт Production (ТЗ 3.5). Маршрут открывает право на аналитику, а право на сами
 * суммы (`project.finance.read`) и направление проверяет сервис до расчёта итогов.
 * Расшифровка строки — `GET /finance/project-economics/:periodId/costs`.
 */
@ApiTags('analytics')
@ApiBearerAuth()
@ApiErrors()
@Controller('analytics/production-finance/projects')
export class ProductionReportController {
  constructor(
    private readonly report: ProductionReport,
    private readonly exports: ProductionReportExport,
  ) {}

  @Get('summary')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Экономика Production: итоги, охват, план и факт, версия',
  })
  @ApiDataResponse(ProductionReportSummaryResponse)
  summary(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProductionReportQueryDto,
  ) {
    return this.report.summary(access, query);
  }

  @Get()
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({ summary: 'Экономика Production: договорные периоды' })
  @ApiDataResponse(ProductionReportRowResponse, 'page')
  rows(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProductionReportRowsQueryDto,
  ) {
    return this.report.rows(access, query, query);
  }

  @Get('export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({ summary: 'Выгрузить экономику Production в Excel' })
  @ApiProduces(XLSX)
  @ApiOkResponse(XLSX_FILE)
  async export(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProductionReportExportQueryDto,
  ) {
    return sendXlsx(await this.exports.xlsx(access, query));
  }

  @Get('metrics/:metric')
  @RequirePermission(P.ANALYTICS_READ)
  @ApiOperation({
    summary: 'Состав показателя: вошедшие и исключённые периоды с причинами',
  })
  @ApiDataResponse(ProductionMetricResponse)
  metric(
    @CurrentAccess() access: AccessContext,
    @Param() { metric }: ProductionMetricParams,
    @Query() query: ProductionReportVersionQueryDto,
  ) {
    return this.report.metric(access, query, metric);
  }
}
