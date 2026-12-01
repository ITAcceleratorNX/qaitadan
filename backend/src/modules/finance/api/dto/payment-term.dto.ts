import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { NullableText } from '../../../../platform/http/text.decorator';
import { IsCurrency } from '../../../../platform/money/is-currency.decorator';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { BASE_CURRENCY } from '../../../../platform/money/money';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import type {
  NewPaymentTerm,
  PaymentTermFields,
} from '../../application/payment-terms.service';

const SCHEMES = enumCodes('paymentScheme');
const MAX_COMMENT_LENGTH = 500;

export class PaymentTermDto implements PaymentTermFields {
  @ApiProperty({
    enum: SCHEMES,
    example: 'FIXED_PLUS_PER_PROJECT',
    description:
      'Заполните только поля своей схемы. FIXED — fixedAmount; PER_PROJECT — perProjectAmount; FIXED_PLUS_PER_PROJECT — обе суммы; PER_UNIT — unitRate и workUnitId; MANUAL — comment и, если нужно, справочная fixedAmount',
  })
  @IsIn(SCHEMES)
  scheme!: EnumCode<'paymentScheme'>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '250000.00',
    description: 'Оклад в месяц, строкой',
  })
  @IsOptional()
  @IsMoney()
  fixedAmount?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '50000.00',
    description: 'Сумма за проект, строкой',
  })
  @IsOptional()
  @IsMoney()
  perProjectAmount?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '7000.00',
    description: 'Сумма за единицу работы, строкой',
  })
  @IsOptional()
  @IsMoney()
  unitRate?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;

  @ApiPropertyOptional({
    default: BASE_CURRENCY,
    description: 'Код ISO 4217',
  })
  @Omittable()
  @IsCurrency()
  currency?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Обязателен для MANUAL',
  })
  @NullableText(MAX_COMMENT_LENGTH)
  comment?: string | null;
}

export class CreatePaymentTermDto
  extends PaymentTermDto
  implements NewPaymentTerm
{
  @ApiProperty({
    example: '2026-12-01',
    description: 'Прежние условия закончатся накануне',
  })
  @IsBusinessDate()
  validFrom!: string;
}
