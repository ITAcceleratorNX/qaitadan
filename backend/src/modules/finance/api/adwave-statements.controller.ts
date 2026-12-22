import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiProperty,
  ApiQuery,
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
import { IsBusinessDate } from '../../../platform/time/is-business-date.decorator';
import { AdwaveDiscrepancies } from '../application/adwave-discrepancies';
import { AdwaveStatementExport } from '../application/adwave-statement-export';
import { AdwaveStatementQuery } from '../application/adwave-statement-query';
import { AdwaveStatementService } from '../application/adwave-statement.service';
import {
  StatementDecisionDto,
  StatementFormDto,
  StatementReturnDto,
  StatementRevisionDto,
  StatementRowsQueryDto,
  StatementVersionQueryDto,
} from './dto/adwave-statement.dto';
import {
  StatementChangesResponse,
  StatementDiscrepanciesResponse,
  StatementIdResponse,
  StatementMonthResponse,
  StatementResponse,
  StatementRowsResponse,
} from './dto/adwave-statement-response.dto';

class MonthParam {
  @ApiProperty({ format: 'date', description: 'Любой день месяца' })
  @IsBusinessDate()
  month!: string;
}

const XLSX =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/**
 * Ведомости AdWave (ТЗ 2.3–2.4): сформировать из расчёта 2.2, передать на проверку,
 * вернуть или утвердить целиком, закрыть месяц с переносом остатков и выгрузить в Excel.
 * Подготовка — accrual.calculate, решение — accrual.approve, закрытие —
 * accrual.period.close, выгрузка — accrual.export, чтение — accrual.basis.read.
 */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('adwave-payroll/statements')
export class AdwaveStatementsController {
  constructor(
    private readonly statements: AdwaveStatementService,
    private readonly query: AdwaveStatementQuery,
    private readonly exports: AdwaveStatementExport,
    private readonly discrepancies: AdwaveDiscrepancies,
  ) {}

  @Get('months/:month')
  @ApiParam({ name: 'month', type: String, format: 'date' })
  @ApiQuery({ name: 'directionId', required: false, type: String })
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Ведомость месяца',
    description:
      'Статус, версия, итоги, замечания, журнал и допустимые действия. Нет ведомости — действующий расчёт и действие «Сформировать».',
  })
  @ApiDataResponse(StatementMonthResponse)
  month(
    @CurrentAccess() access: AccessContext,
    @Param() { month }: MonthParam,
    @Query('directionId') directionId?: string,
  ) {
    return this.query.month(access, month, directionId);
  }

  @Post()
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Сформировать или обновить ведомость из расчёта 2.2',
    description:
      'Тот же запуск возвращает текущую версию без дубля; новый запуск — следующая версия. Только для черновика.',
  })
  @ApiDataResponse(StatementIdResponse, 'one', 201)
  form(@CurrentAccess() access: AccessContext, @Body() body: StatementFormDto) {
    return this.statements.form(access, body);
  }

  @Get(':id')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({ summary: 'Ведомость: заголовок, итоги, замечания, журнал' })
  @ApiDataResponse(StatementResponse)
  get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.query.get(access, id);
  }

  @Get(':id/rows')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Строки ведомости с разворотом по ролям и проектам',
    description: 'Фильтры меняют отображение, а не состав ведомости.',
  })
  @ApiDataResponse(StatementRowsResponse)
  rows(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StatementRowsQueryDto,
  ) {
    return this.query.rows(access, id, query, query);
  }

  @Get(':id/changes')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Изменения версии относительно предыдущей',
    description: 'Старая сумма, новая, разница и что изменилось по сотруднику.',
  })
  @ApiDataResponse(StatementChangesResponse)
  changes(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StatementVersionQueryDto,
  ) {
    return this.query.changes(access, id, query.revision);
  }

  @Get(':id/discrepancies')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Расхождение защищённой ведомости с текущими данными',
    description:
      'Только для утверждённой и закрытой: суммы не меняются. Поправку в открытом месяце создаёт пользователь с правом корректировки; учтённое поправками вычитается.',
  })
  @ApiDataResponse(StatementDiscrepanciesResponse)
  discrepancy(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.discrepancies.get(access, id);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Передать на проверку',
    description: 'Только актуальная полная версия без замечаний.',
  })
  @ApiDataResponse(StatementIdResponse)
  submit(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StatementRevisionDto,
  ) {
    return this.statements.transition(access, id, 'SUBMIT', body);
  }

  @Post(':id/return')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_APPROVE)
  @ApiOperation({ summary: 'Вернуть на доработку с комментарием' })
  @ApiDataResponse(StatementIdResponse)
  returnToDraft(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StatementReturnDto,
  ) {
    return this.statements.transition(access, id, 'RETURN', body);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_APPROVE)
  @ApiOperation({
    summary: 'Утвердить ведомость целиком',
    description:
      'Повторная проверка; устаревшая версия — ADWAVE_STATEMENT_CONFLICT. Тот же ключ возвращает прежнее решение.',
  })
  @ApiDataResponse(StatementIdResponse)
  approve(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StatementDecisionDto,
  ) {
    return this.statements.transition(access, id, 'APPROVE', body);
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_PERIOD_CLOSE)
  @ApiOperation({
    summary: 'Закрыть месяц',
    description:
      'Только утверждённая версия. Переносы остатков и закрытие — одной транзакцией; при сбое ведомость остаётся утверждённой.',
  })
  @ApiDataResponse(StatementIdResponse)
  close(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: StatementDecisionDto,
  ) {
    return this.statements.transition(access, id, 'CLOSE', body);
  }

  @Get(':id/export')
  @RequirePermission(P.ACCRUAL_EXPORT)
  @ApiOperation({
    summary: 'Выгрузить ведомость в Excel (XLSX)',
    description:
      'Листы «Свод», «Детализация», «Переносы». Полная версия без фильтров; статус не меняется.',
  })
  @ApiProduces(XLSX)
  @ApiOkResponse({
    description: 'Файл XLSX',
    content: { [XLSX]: { schema: { type: 'string', format: 'binary' } } },
  })
  async export(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: StatementVersionQueryDto,
  ) {
    const file = await this.exports.xlsx(access, id, query.revision);
    return new StreamableFile(Buffer.from(file.content), {
      type: XLSX,
      disposition: `attachment; filename="${file.fileName}"`,
    });
  }
}
