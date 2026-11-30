import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsForeignCurrency } from '../../../../platform/money/is-foreign-currency.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type {
  ExchangeRateFilter,
  NewExchangeRate,
} from '../../application/exchange-rates.service';

export class CreateExchangeRateDto implements NewExchangeRate {
  @ApiProperty({ example: 'USD', description: 'Код ISO 4217, кроме KZT' })
  @IsForeignCurrency()
  currency!: string;

  @ApiProperty({ example: '2026-12-01' })
  @IsBusinessDate()
  rateDate!: string;

  @ApiProperty({
    example: '520.15',
    description: 'Сколько тенге стоит единица валюты, число строкой',
  })
  @IsPositiveDecimal({ integer: 12, fraction: 6 })
  rateToKzt!: string;
}

export class CorrectExchangeRateDto extends PickType(CreateExchangeRateDto, [
  'rateToKzt',
]) {}

export class ExchangeRateQueryDto
  extends PageQueryDto
  implements ExchangeRateFilter
{
  @ApiPropertyOptional({ example: 'USD' })
  @Omittable()
  @IsForeignCurrency()
  currency?: string;

  @ApiPropertyOptional({ example: '2026-12-01', description: 'С этой даты' })
  @Omittable()
  @IsBusinessDate()
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31', description: 'По эту дату' })
  @Omittable()
  @IsBusinessDate()
  to?: string;
}
