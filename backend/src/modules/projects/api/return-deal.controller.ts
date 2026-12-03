import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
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
import {
  presentReturnedDeal as presentDeal,
  ReturnedDealResponse as SalesDealResponse,
  ReturnDealDto,
} from '../../documents';
import { ReturnProjectDealUseCase } from '../application/return-project-deal.use-case';

@ApiTags('deals')
@ApiBearerAuth()
@ApiErrors()
@Controller('deals')
export class ReturnDealController {
  constructor(private readonly useCase: ReturnProjectDealUseCase) {}
  @Post(':id/return')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(SalesDealResponse)
  @ApiOperation({
    operationId: 'DealsController_returnToProposal',
    summary:
      'Вернуть на 1.7 с закрытием договоров и снятием предподбора (§19.1 №26)',
  })
  async returnToProposal(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReturnDealDto,
  ) {
    return presentDeal(
      access,
      await this.useCase.execute(access, id, dto.version, dto.comment),
    );
  }
}
