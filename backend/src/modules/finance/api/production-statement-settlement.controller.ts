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
import { StatementCarryoversQuery } from '../application/payroll-statement/statement-carryovers-query';
import {
  ProductionStatementRemainderResponse,
  ProductionStatementRemaindersQueryDto,
} from './dto/production-statement-settlement.dto';

/** Что связывает ведомость с другими месяцами: остатки, расхождения и поправки (ТЗ 3.3 §4). */
@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller('finance/production-payroll/statements')
export class ProductionStatementSettlementController {
  constructor(private readonly remainders: StatementCarryoversQuery) {}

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
}
