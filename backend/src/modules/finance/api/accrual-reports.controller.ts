import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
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
import {
  AccrualExportService,
  AccrualReports,
} from '../application/accrual-reports';
import {
  AccrualComparisonQueryDto,
  AccrualFilterDto,
} from './dto/finance-query.dto';
import { AccrualComparisonResponse } from './dto/finance-response.dto';

/** Сравнение месяцев и выгрузка реестра начислений (ТЗ финансов §3, P1). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/accruals')
export class AccrualReportsController {
  constructor(
    private readonly reports: AccrualReports,
    private readonly exports: AccrualExportService,
  ) {}

  @Get('comparison')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary:
      'Сравнение месяцев по видам начислений: те же фильтры и область, что у реестра',
  })
  @ApiDataResponse(AccrualComparisonResponse)
  comparison(
    @CurrentAccess() access: AccessContext,
    @Query() filter: AccrualComparisonQueryDto,
  ) {
    return this.reports.comparison(access, filter);
  }

  @Get('export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({
    summary:
      'Выгрузка реестра в CSV (UTF-8, «;»): колонки расчёта — с правом на основания',
  })
  @ApiProduces('text/csv')
  @ApiOkResponse({
    description: 'Файл CSV',
    content: { 'text/csv': { schema: { type: 'string' } } },
  })
  async export(
    @CurrentAccess() access: AccessContext,
    @Query() filter: AccrualFilterDto,
  ) {
    const csv = await this.exports.csv(access, filter);
    const name = `accruals-${filter.accrualMonth?.slice(0, 7) ?? 'all'}.csv`;
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${name}"`,
    });
  }
}
