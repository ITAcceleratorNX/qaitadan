import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, Matches } from 'class-validator';
import { type EnumCode, enumCodes } from '../../domain/enum-labels';
import type { PayRules, PayRulesInput } from '../../domain/pay-rules';

const NOT_CHOSEN = 'null — не выбрано, расчёт попросит уточнить';
const RATE = `Для PER_PROJECT, FIXED_PLUS_PER_PROJECT и MANUAL. ${NOT_CHOSEN}`;
const COMMISSION = `Только для COMMISSION. ${NOT_CHOSEN}`;
const nullable = (
  name: Parameters<typeof enumCodes>[0],
  description: string,
) => ({ enum: enumCodes(name), nullable: true, description });

/** Правила оплаты в запросе: одинаковы у условий сотрудника и базовой ставки. */
export class PaymentRulesDto implements PayRulesInput {
  @ApiPropertyOptional(
    nullable(
      'paymentRateBasis',
      `${RATE}. Не передано — CONTRACT_PERIOD, как раньше`,
    ),
  )
  @IsOptional()
  @IsIn(enumCodes('paymentRateBasis'))
  rateBasis?: EnumCode<'paymentRateBasis'> | null;

  @ApiPropertyOptional(
    nullable('payPercentSource', `${RATE}. Не передано — NOT_APPLIED`),
  )
  @IsOptional()
  @IsIn(enumCodes('payPercentSource'))
  payPercentSource?: EnumCode<'payPercentSource'> | null;

  @ApiPropertyOptional(
    nullable('overLimitRule', `Только если ставка с процентом. ${NOT_CHOSEN}`),
  )
  @IsOptional()
  @IsIn(enumCodes('overLimitRule'))
  overLimitRule?: EnumCode<'overLimitRule'> | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '5.5',
    description: 'Комиссия, % от 0 до 100. Обязательна для COMMISSION',
  })
  @IsOptional()
  @Matches(/^\d{1,3}(\.\d{1,4})?$/)
  commissionPercent?: string | null;

  @ApiPropertyOptional(nullable('commissionBase', COMMISSION))
  @IsOptional()
  @IsIn(enumCodes('commissionBase'))
  commissionBase?: EnumCode<'commissionBase'> | null;

  @ApiPropertyOptional(nullable('commissionEvent', COMMISSION))
  @IsOptional()
  @IsIn(enumCodes('commissionEvent'))
  commissionEvent?: EnumCode<'commissionEvent'> | null;

  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    description: `Начислять за продление. ${COMMISSION}`,
  })
  @IsOptional()
  @IsBoolean()
  commissionOnProlongation?: boolean | null;
}

export class PayRulesResponse implements PayRules {
  @ApiProperty(nullable('paymentRateBasis', RATE))
  rateBasis!: EnumCode<'paymentRateBasis'> | null;
  @ApiProperty(nullable('payPercentSource', RATE))
  payPercentSource!: EnumCode<'payPercentSource'> | null;
  @ApiProperty(nullable('overLimitRule', NOT_CHOSEN))
  overLimitRule!: EnumCode<'overLimitRule'> | null;
  @ApiProperty({ type: String, nullable: true, example: '5.5' })
  commissionPercent!: string | null;
  @ApiProperty(nullable('commissionBase', COMMISSION))
  commissionBase!: EnumCode<'commissionBase'> | null;
  @ApiProperty(nullable('commissionEvent', COMMISSION))
  commissionEvent!: EnumCode<'commissionEvent'> | null;
  @ApiProperty({ type: Boolean, nullable: true, description: COMMISSION })
  commissionOnProlongation!: boolean | null;
}
