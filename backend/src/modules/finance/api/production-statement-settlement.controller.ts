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
import { StatementCarryoversQuery } from '../application/payroll-statement/statement-carryovers-query';
import { StatementCorrectionsService } from '../application/payroll-statement/statement-corrections.service';
import { StatementDiscrepanciesQuery } from '../application/payroll-statement/statement-discrepancies-query';
import {
  ProductionStatementCorrectionDto,
  ProductionStatementCorrectionLinkDto,
  ProductionStatementCorrectionResponse,
  ProductionStatementDiscrepancyResponse,
  ProductionStatementRemainderResponse,
  ProductionStatementRemaindersQueryDto,
} from './dto/production-statement-settlement.dto';

/** Что связывает ведомость с другими месяцами: остатки, расхождения и поправки (ТЗ 3.3 §4). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll/statements')
export class ProductionStatementSettlementController {
  constructor(
    private readonly remainders: StatementCarryoversQuery,
    private readonly discrepancies: StatementDiscrepanciesQuery,
    private readonly corrections: StatementCorrectionsService,
  ) {}

  @Get(':id/carryovers')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Остатки следующих месяцев и что с ними сделает закрытие',
  })
  @ApiDataResponse(ProductionStatementRemainderResponse, 'page')
  carryovers(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ProductionStatementRemaindersQueryDto,
  ) {
    return this.remainders.list(access, id, query);
  }

  @Get(':id/discrepancies')
  @RequirePermission(P.ACCRUAL_BASIS_READ)
  @ApiOperation({
    summary: 'Чем утверждённая ведомость отличается от новых данных',
    description:
      'Суммы ведомости не меняются: каждую разницу закрывает поправка в открытом месяце.',
  })
  @ApiDataResponse(ProductionStatementDiscrepancyResponse, 'page')
  differences(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.discrepancies.list(access, id, page);
  }

  @Post(':id/corrections')
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({
    summary: 'Оформить поправку ровно на расхождение',
    description:
      'Поправка входит в сумму открытого месяца и ссылается на строку утверждённой ведомости.',
  })
  @ApiDataResponse(ProductionStatementCorrectionResponse, 'one', 201)
  correct(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductionStatementCorrectionDto,
  ) {
    return this.corrections.create(access, id, body);
  }

  @Post(':id/corrections/existing')
  @RequirePermission(P.ACCRUAL_ADJUST)
  @ApiOperation({
    summary: 'Связать расхождение с уже оформленной поправкой',
  })
  @ApiDataResponse(ProductionStatementCorrectionResponse, 'one', 201)
  linkCorrection(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ProductionStatementCorrectionLinkDto,
  ) {
    return this.corrections.link(access, id, body);
  }
}
