import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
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
import { ExchangeRatesService } from '../application/exchange-rates.service';
import {
  CorrectExchangeRateDto,
  CreateExchangeRateDto,
  ExchangeRateQueryDto,
} from './dto/exchange-rate.dto';

@ApiTags('references')
@ApiBearerAuth()
@Controller('references/exchange-rates')
export class ExchangeRatesController {
  constructor(private readonly exchangeRates: ExchangeRatesService) {}

  @Get()
  @RequirePermission(P.REFERENCES_READ)
  @ApiOperation({ summary: 'List exchange rates to KZT, newest first' })
  findAll(@Query() query: ExchangeRateQueryDto) {
    return this.exchangeRates.findAll(query);
  }

  @Post()
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({
    summary: 'Add a rate for a currency and date',
    description:
      'Один курс на валюту и дату: повторный запрос вернёт 409 EXCHANGE_RATE_EXISTS.',
  })
  create(
    @CurrentAccess() access: AccessContext,
    @Body() dto: CreateExchangeRateDto,
  ) {
    return this.exchangeRates.create(access, dto);
  }

  @Patch(':id')
  @RequirePermission(P.REFERENCES_WRITE)
  @ApiOperation({
    summary: 'Correct a rate value',
    description: 'Документы хранят свой снимок курса и не изменятся.',
  })
  correct(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrectExchangeRateDto,
  ) {
    return this.exchangeRates.correct(id, dto.rateToKzt);
  }
}
