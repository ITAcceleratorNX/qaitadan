import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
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
import { AssignmentPayPercentsService } from '../application/assignment-pay-percents.service';
import { PayPercentDto, PayPercentResponse } from './dto/pay-percent.dto';

@ApiTags('project-team')
@ApiBearerAuth()
@ApiErrors()
@Controller('project-assignments/:id')
export class AssignmentPayPercentsController {
  constructor(private readonly percents: AssignmentPayPercentsService) {}

  @Get('pay-percents')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiDataResponse(PayPercentResponse, 'page')
  @ApiOperation({
    summary:
      'Процент для оплаты: решения по договорным периодам, новые первыми',
    description:
      'В периоде действует последняя версия. Нет ни одной — действует правило из условий оплаты.',
  })
  list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() page: PageQueryDto,
  ) {
    return this.percents.list(access, id, page);
  }

  @Put('pay-percent')
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiDataResponse(PayPercentResponse)
  @ApiOperation({
    summary: 'Выбрать источник процента или ввести его вручную за период',
    description:
      'Создаёт новую версию с причиной, прежние остаются. version — назначения. Начисления не создаются.',
  })
  choose(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayPercentDto,
  ) {
    const { version, idempotencyKey, ...fields } = dto;
    return this.percents.choose(access, id, version, fields, idempotencyKey);
  }
}
