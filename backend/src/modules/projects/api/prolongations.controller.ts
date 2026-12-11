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
import { ProlongationsService } from '../application/prolongations.service';
import {
  ProlongationCallDto,
  ProlongationCardDetailResponse,
  ProlongationQueryDto,
  ProlongationReportDto,
  ProlongationCardResponse,
} from './dto/prolongation.dto';

/**
 * Пролонгация (ТЗ «Пролонгация и аналитика» §4, §6.1): реестр, карточка, подготовка отчёта
 * и созвон. Итог и новый период — POST /project-periods/:id/prolongation.
 */
@ApiTags('prolongations')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class ProlongationsController {
  constructor(private readonly prolongations: ProlongationsService) {}

  @Get('prolongations')
  @RequirePermission(P.PROLONGATION_READ)
  @ApiDataResponse(ProlongationCardResponse, 'page')
  @ApiOperation({
    summary:
      'Реестр пролонгаций: дата, ответственный, подготовка, просрочка, блокер и итог',
  })
  list(
    @CurrentAccess() access: AccessContext,
    @Query() query: ProlongationQueryDto,
  ) {
    const { page, limit, ...filter } = query;
    return this.prolongations.list(access, filter, { page, limit });
  }

  @Get('prolongations/:periodId')
  @RequirePermission(P.PROLONGATION_READ)
  @ApiDataResponse(ProlongationCardDetailResponse)
  @ApiOperation({
    summary: 'Карточка пролонгации периода: отчёт, созвон, итог и история',
  })
  get(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
  ) {
    return this.prolongations.get(access, periodId);
  }

  @Put('prolongations/:periodId/report')
  @RequirePermission(P.PROLONGATION_WRITE)
  @ApiDataResponse(ProlongationCardResponse)
  @ApiOperation({
    summary:
      'Ответственный: готовность предварительного отчёта, комментарий, ссылка',
  })
  report(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: ProlongationReportDto,
  ) {
    return this.prolongations.saveReport(access, periodId, dto);
  }

  @Put('prolongations/:periodId/call')
  @RequirePermission(P.PROLONGATION_WRITE)
  @ApiDataResponse(ProlongationCardResponse)
  @ApiOperation({
    summary:
      'Ответственный: дата созвона (событие в календаре), итоги, обратная связь и план',
  })
  call(
    @CurrentAccess() access: AccessContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: ProlongationCallDto,
  ) {
    return this.prolongations.saveCall(access, periodId, dto);
  }
}
