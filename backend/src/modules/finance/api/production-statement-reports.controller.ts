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
import { StatementExport } from '../application/payroll-statement/statement-export';
import { StatementPartsQuery } from '../application/payroll-statement/statement-parts';
import {
  ProductionStatementPartResponse,
  ProductionStatementPartsQueryDto,
} from './dto/production-statement-part.dto';
import { ProductionStatementVersionQueryDto } from './dto/production-statement.dto';
import { sendXlsx, XLSX, XLSX_FILE } from './xlsx-response';

/** Ведомость наружу: файл для бухгалтерии и строки для экономики проектов (ТЗ 3.3 §6). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll')
export class ProductionStatementReportsController {
  constructor(
    private readonly exports: StatementExport,
    private readonly parts: StatementPartsQuery,
  ) {}

  @Get('statements/:id/export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({
    summary: 'Выгрузить версию ведомости в Excel (XLSX)',
    description:
      'Листы «Свод», «Начисления», «Переносы», «Партнёры»: вся версия без фильтров экрана. Нужен и просмотр оснований.',
  })
  @ApiProduces(XLSX)
  @ApiOkResponse(XLSX_FILE)
  async export(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementVersionQueryDto,
  ) {
    return sendXlsx(await this.exports.xlsx(access, id, query));
  }

  @Get('parts')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Части расхода из ведомостей направления для экономики проектов',
    description:
      'Каждое основание — один раз, переносы расход не повторяют. Подтверждённые отделены от предварительных полем confirmation.',
  })
  @ApiDataResponse(ProductionStatementPartResponse, 'page')
  list(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProductionStatementPartsQueryDto,
  ) {
    return this.parts.list(access, query);
  }
}
