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
import { AdwaveEmployeeTermsService } from '../application/adwave-employee-terms.service';
import { AdwaveRates } from '../application/adwave-rates';
import {
  AdwaveRateResponse,
  CalculationInputResponse,
  RateIssuesQueryDto,
  TermDto,
  TermProposalQueryDto,
  TermProposalResponse,
  TermResponse,
} from './dto/adwave-terms.dto';

@ApiTags('employees')
@ApiBearerAuth()
@ApiErrors()
@Controller('employees/:employeeId/adwave-terms')
export class AdwaveTermsController {
  constructor(private readonly terms: AdwaveEmployeeTermsService) {}

  @Get()
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'Условия оплаты AdWave сотрудника: все версии по ролям',
  })
  @ApiDataResponse(TermResponse, 'list')
  list(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
  ) {
    return this.terms.list(access, employeeId);
  }

  @Get('proposal')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'Предложенные значения: шаблон роли и грейда на дату',
    description:
      'Копирайтеру процент не подставляется. Без опубликованного шаблона все значения — «Требует уточнения».',
  })
  @ApiDataResponse(TermProposalResponse)
  proposal(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Query() query: TermProposalQueryDto,
  ) {
    return this.terms.proposal(access, employeeId, query);
  }

  @Post()
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary: 'Сохранить условия: новая версия с даты, прежняя закрывается',
  })
  @ApiDataResponse(TermResponse, 'one', 201)
  save(
    @CurrentAccess() access: AccessContext,
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Body() body: TermDto,
  ) {
    return this.terms.save(access, employeeId, body);
  }
}

@ApiTags('finance')
@ApiBearerAuth()
@ApiErrors()
@Controller()
export class AdwaveRatesController {
  constructor(private readonly rates: AdwaveRates) {}

  @Get('project-assignments/:id/adwave-rate')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary:
      'Ставка назначения AdWave по периодам: источник, параметры, пропуски',
  })
  @ApiDataResponse(AdwaveRateResponse, 'list')
  view(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rates.view(access, id);
  }

  @Post('project-assignments/:id/adwave-rate/check')
  @HttpCode(200)
  @RequirePermission(P.COMPENSATION_WRITE)
  @ApiOperation({
    summary:
      'Проверить повторно: закрепить ставку, если условия уже согласованы',
    description:
      'Закреплённая ставка не меняется и не дублируется. Начислений не создаёт.',
  })
  @ApiDataResponse(AdwaveRateResponse, 'list')
  check(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rates.check(access, id);
  }

  @Get('projects/:id/adwave-rates')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({ summary: 'Ставки AdWave команды проекта' })
  @ApiDataResponse(AdwaveRateResponse, 'list')
  project(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rates.forProject(access, id);
  }

  @Get('finance/adwave-rates/issues')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({ summary: 'Назначения AdWave, которые требуют уточнения' })
  @ApiDataResponse(AdwaveRateResponse, 'page')
  issues(
    @CurrentAccess() access: AccessContext,
    @Query() query: RateIssuesQueryDto,
  ) {
    return this.rates.issues(access, query);
  }

  @Get('project-periods/:id/adwave-calculation-input')
  @RequirePermission(P.COMPENSATION_READ)
  @ApiOperation({
    summary: 'Данные периода для расчёта AdWave (без итоговых сумм зарплаты)',
  })
  @ApiDataResponse(CalculationInputResponse)
  calculationInput(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.rates.calculationInput(access, id);
  }
}
