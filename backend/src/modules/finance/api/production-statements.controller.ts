import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import {
  type StatementMoveRequest,
  StatementMovesService,
} from '../application/payroll-statement/statement-moves.service';
import { StatementQuery } from '../application/payroll-statement/statement-query';
import type { StatementMove } from '../domain/payroll-statement';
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
  ProductionStatementMoveDto,
  ProductionStatementReturnDto,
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
    private readonly moves: StatementMovesService,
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

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_STATEMENT_SUBMIT)
  @ApiOperation({
    summary: 'Отправить ведомость на проверку',
    description:
      'Сначала обновляет расчёт. Данные изменились — 409 PAYROLL_STATEMENT_OUTDATED, есть неисправленные строки — 409 PAYROLL_STATEMENT_BLOCKED с кодами причин.',
  })
  @ApiDataResponse(ProductionStatementResponse)
  submit(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductionStatementMoveDto,
  ) {
    return this.move(access, id, 'SUBMIT', body);
  }

  @Post(':id/return')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_STATEMENT_RETURN)
  @ApiOperation({
    summary: 'Вернуть ведомость в черновик с комментарием',
  })
  @ApiDataResponse(ProductionStatementResponse)
  returnToDraft(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductionStatementReturnDto,
  ) {
    return this.move(access, id, 'RETURN', body);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_APPROVE)
  @ApiOperation({
    summary: 'Утвердить ведомость и её начисления',
    description:
      'Проверяет то же, что отправка. Если данные изменились, ведомость возвращается в черновик, а ответ — 409 PAYROLL_STATEMENT_OUTDATED.',
  })
  @ApiDataResponse(ProductionStatementResponse)
  approve(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductionStatementMoveDto,
  ) {
    return this.move(access, id, 'APPROVE', body);
  }

  @Post(':id/close')
  @HttpCode(200)
  @RequirePermission(P.ACCRUAL_PERIOD_CLOSE)
  @ApiOperation({
    summary: 'Закрыть месяц и передать остатки',
    description:
      'Переносы и статус записываются вместе. Следующий месяц уже утверждён с другой суммой части — 409 PAYROLL_CARRYOVER_TARGET_LOCKED, статус не меняется.',
  })
  @ApiDataResponse(ProductionStatementResponse)
  close(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductionStatementMoveDto,
  ) {
    return this.move(access, id, 'CLOSE', body);
  }

  private async move(
    access: AccessContext,
    id: string,
    move: StatementMove,
    body: StatementMoveRequest,
  ) {
    await this.moves.move(access, id, move, body);
    return this.query.view(access, id);
  }
}
