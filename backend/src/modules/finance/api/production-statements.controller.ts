import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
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
import { PageQueryDto } from '../../../platform/http/page';
import { PayrollStatementsService } from '../application/payroll-statement/payroll-statements.service';
import { StatementLinesQuery } from '../application/payroll-statement/statement-lines-query';
import { StatementQuery } from '../application/payroll-statement/statement-query';
import { PayrollDirectionQueryDto } from './dto/production-payroll.dto';
import {
  ProductionStatementChangeResponse,
  ProductionStatementEventResponse,
  ProductionStatementLineResponse,
  ProductionStatementMonthResponse,
  ProductionStatementOptionsResponse,
  ProductionStatementRecipientResponse,
  ProductionStatementResponse,
  ProductionStatementSelectionResponse,
  ProductionStatementVersionResponse,
} from './dto/production-statement-response.dto';
import {
  ProductionStatementChangesQueryDto,
  ProductionStatementFilterDto,
  ProductionStatementFormDto,
  ProductionStatementRowsQueryDto,
  ProductionStatementVersionQueryDto,
} from './dto/production-statement.dto';
import { ParseMonthPipe } from './finance-params';

/** Ведомости Production (ТЗ 3.3): месяц направления, его версии и строки. */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll/statements')
export class ProductionStatementsController {
  constructor(
    private readonly statements: PayrollStatementsService,
    private readonly query: StatementQuery,
    private readonly rows: StatementLinesQuery,
  ) {}

  @Get('months/:month')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Ведомость месяца и расчёт, из которого её формируют',
  })
  @ApiDataResponse(ProductionStatementMonthResponse)
  month(
    @CurrentAccess() access: AccessContext,
    @Param('month', ParseMonthPipe) month: string,
    @Query() { directionId }: PayrollDirectionQueryDto,
  ) {
    return this.query.month(access, directionId, month);
  }

  @Post()
  @RequirePermission(P.ACCRUAL_CALCULATE)
  @ApiOperation({
    summary: 'Сформировать ведомость или обновить черновик',
    description:
      'Собирает версию из выбранного расчёта 3.2. Если содержание прежнее, новая версия не создаётся. Утверждённую ведомость не меняет: 409 PAYROLL_STATEMENT_LOCKED.',
  })
  @ApiDataResponse(ProductionStatementResponse, 'one', 201)
  async form(
    @CurrentAccess() access: AccessContext,
    @Body() body: ProductionStatementFormDto,
  ) {
    return this.query.view(access, await this.statements.form(access, body));
  }

  @Get(':id')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'Статус, актуальность, итоги и доступные действия',
  })
  @ApiDataResponse(ProductionStatementResponse)
  view(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.query.view(access, id);
  }

  @Get(':id/versions')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Версии ведомости, новые сверху' })
  @ApiDataResponse(ProductionStatementVersionResponse, 'page')
  versions(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.query.versions(access, id, page);
  }

  @Get(':id/events')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({
    summary: 'История решений: кто, когда, какая версия, причина',
  })
  @ApiDataResponse(ProductionStatementEventResponse, 'page')
  events(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.query.events(access, id, page);
  }

  @Get(':id/recipients')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Одна строка на получателя' })
  @ApiDataResponse(ProductionStatementRecipientResponse, 'page')
  recipients(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementRowsQueryDto,
  ) {
    return this.rows.recipients(access, id, query);
  }

  @Get(':id/totals')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Итоги выборки по тем же фильтрам, что у списка' })
  @ApiDataResponse(ProductionStatementSelectionResponse)
  totals(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementFilterDto,
  ) {
    return this.rows.totals(access, id, query);
  }

  @Get(':id/options')
  @RequirePermission(P.ACCRUAL_READ)
  @ApiOperation({ summary: 'Проекты и получатели версии для фильтров' })
  @ApiDataResponse(ProductionStatementOptionsResponse)
  options(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementVersionQueryDto,
  ) {
    return this.rows.options(access, id, query);
  }

  @Get(':id/lines')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Расшифровка: строки версии с основаниями и переносами',
  })
  @ApiDataResponse(ProductionStatementLineResponse, 'page')
  lines(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementRowsQueryDto,
  ) {
    return this.rows.lines(access, id, query);
  }

  @Get(':id/changes')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Построчная разница с прежней версией или действующим расчётом',
  })
  @ApiDataResponse(ProductionStatementChangeResponse, 'page')
  changes(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementChangesQueryDto,
  ) {
    return this.rows.changes(access, id, query);
  }
}
