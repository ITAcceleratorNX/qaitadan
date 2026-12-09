import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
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
import { VersionDto } from '../../../platform/http/version.dto';
import { CalculationsService } from '../application/calculations.service';
import {
  MOTIVATION_NOT_CONFIGURED,
  presentCalculation,
  presentResult,
} from './calculation.presenter';
import {
  CalculationFieldsDto,
  ReplaceCalculationDto,
} from './dto/calculation.dto';
import {
  CalculationContextResponse,
  CalculationResponse,
  CalculationResultResponse,
} from './dto/calculation-response.dto';

/**
 * Калькулятор проекта в карточке сделки (этап 1.4). Чтение — с правом на маржу сделки,
 * изменение — ответственному с deal.write; итоги всегда считает сервер.
 */
@ApiTags('calculations')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class CalculationsController {
  constructor(private readonly service: CalculationsService) {}

  @Get('deals/:dealId/calculation-context')
  @RequirePermission(P.DEAL_FINANCE_READ)
  @ApiDataResponse(CalculationContextResponse)
  @ApiOperation({
    summary: 'Доступные роли, наличие ставок и финансового профиля',
    description: 'Значения ставок и профиля не возвращаются.',
  })
  async context(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
  ) {
    return {
      ...(await this.service.context(access, dealId)),
      motivation: MOTIVATION_NOT_CONFIGURED,
    };
  }
  @Post('deals/:dealId/calculations/preview')
  @HttpCode(200)
  @RequirePermission(P.DEAL_FINANCE_READ)
  @ApiDataResponse(CalculationResultResponse)
  @ApiOperation({ summary: 'Пересчитать без сохранения' })
  async preview(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body() dto: CalculationFieldsDto,
  ) {
    const { result, roleNames } = await this.service.preview(
      access,
      dealId,
      dto,
    );
    return presentResult(access, result, roleNames);
  }
  @Get('deals/:dealId/calculations')
  @RequirePermission(P.DEAL_FINANCE_READ)
  @ApiDataResponse(CalculationResponse, 'list')
  @ApiOperation({ summary: 'История версий расчёта, новые первыми' })
  async list(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
  ) {
    const views = await this.service.list(access, dealId);
    return views.map((view) => presentCalculation(access, view));
  }
  @Post('deals/:dealId/calculations')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(CalculationResponse, 'one', 201)
  @ApiOperation({ summary: 'Создать черновик версии расчёта' })
  async create(
    @CurrentAccess() access: AccessContext,
    @Param('dealId', ParseUUIDPipe) dealId: string,
    @Body() dto: CalculationFieldsDto,
  ) {
    return presentCalculation(
      access,
      await this.service.create(access, dealId, dto),
    );
  }
  @Get('calculations/:id')
  @RequirePermission(P.DEAL_FINANCE_READ)
  @ApiDataResponse(CalculationResponse)
  @ApiOperation({ summary: 'Версия расчёта' })
  async get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return presentCalculation(access, await this.service.get(access, id));
  }
  @Put('calculations/:id')
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(CalculationResponse)
  @ApiOperation({ summary: 'Заменить состав черновика расчёта' })
  async replace(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceCalculationDto,
  ) {
    const { version, ...fields } = dto;
    return presentCalculation(
      access,
      await this.service.update(access, id, version, fields),
    );
  }
  @Post('calculations/:id/fix')
  @HttpCode(200)
  @RequirePermission(P.DEAL_WRITE)
  @ApiDataResponse(CalculationResponse)
  @ApiOperation({
    summary: 'Зафиксировать версию: неизменяемый снимок ставок и итогов',
    description:
      'Неполный расчёт не фиксируется (422 CALCULATION_INCOMPLETE). Прежняя зафиксированная версия становится заменённой.',
  })
  async fix(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
  ) {
    return presentCalculation(
      access,
      await this.service.fix(access, id, dto.version),
    );
  }
}
