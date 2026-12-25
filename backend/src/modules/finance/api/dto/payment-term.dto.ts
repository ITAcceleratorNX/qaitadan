import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  Matches,
  ValidateNested,
} from 'class-validator';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { QueryBoolean } from '../../../../platform/http/query-boolean.decorator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { IsCurrency } from '../../../../platform/money/is-currency.decorator';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { BASE_CURRENCY } from '../../../../platform/money/money';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { type EnumCode, enumCodes, PaymentRulesDto } from '../../../directory';
import type {
  NewPaymentTerm,
  ApplicablePaymentTermQuery,
  PaymentTermFilter,
  PaymentTermFields,
  PaymentTermTierInput,
} from '../../application/payment-terms.service';

const SCHEMES = enumCodes('paymentScheme');
const MAX_COMMENT_LENGTH = 500;

export class PaymentTermDto
  extends PaymentRulesDto
  implements PaymentTermFields
{
  @IdempotencyKey({ optional: true }) idempotencyKey?: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  specializationId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  directionId?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  baseRateCardId?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  plannedProjectsPerPerson?: number | null;

  @ApiPropertyOptional({ type: () => [PaymentTermTierDto] })
  @IsOptional()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PaymentTermTierDto)
  tiers?: PaymentTermTierDto[];

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Единица измерения диапазона. По умолчанию — единица работы.',
  })
  @IsOptional()
  @IsUUID()
  tierUnitId?: string | null;

  @ApiPropertyOptional({
    enum: enumCodes('paymentTierBasis'),
    description:
      'Диапазоны по объёму или по длительности каждого ролика в целых секундах; без поля — прежнее основание, у новых условий VOLUME',
  })
  @Omittable()
  @IsIn(enumCodes('paymentTierBasis'))
  tierBasis?: EnumCode<'paymentTierBasis'>;

  @ApiProperty({ maxLength: 1000 })
  @Text(1000)
  reason!: string;

  @ApiProperty({
    enum: SCHEMES,
    example: 'FIXED_PLUS_PER_PROJECT',
    description:
      'Заполните только поля своей схемы. FIXED — fixedAmount; PER_PROJECT — perProjectAmount; FIXED_PLUS_PER_PROJECT — обе суммы; PER_UNIT — workUnitId и unitRate либо tiers; MANUAL — comment и, если нужно, справочная fixedAmount; COMMISSION — commissionPercent',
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

export class PaymentTermTierDto implements PaymentTermTierInput {
  @ApiProperty({ example: '0' })
  @Matches(/^\d{1,9}(\.\d{1,3})?$/)
  fromVolume!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^\d{1,9}(\.\d{1,3})?$/)
  toVolume?: string | null;

  @ApiProperty() @IsBoolean() fromInclusive!: boolean;
  @ApiProperty() @IsBoolean() toInclusive!: boolean;

  @ApiProperty({ example: '5000.00' })
  @IsMoney()
  rate!: string;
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

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Назначение в проекте: индивидуальная ставка вместо базовых условий. Её затем выбирают в назначении',
  })
  @IsOptional()
  @IsUUID()
  assignmentId?: string | null;
}

export class CreatePaymentTermVersionDto extends OmitType(
  CreatePaymentTermDto,
  ['specializationId', 'directionId', 'assignmentId'] as const,
) {}

export class PaymentTermQueryDto
  extends PageQueryDto
  implements PaymentTermFilter
{
  @ApiPropertyOptional({ example: '2026-12-01' })
  @Omittable()
  @IsBusinessDate()
  date?: string;

  @ApiPropertyOptional({
    description:
      'Индивидуальные условия этого назначения; без него — базовые условия сотрудника',
  })
  @Omittable()
  @IsUUID()
  assignmentId?: string;

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  specializationId?: string;

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  directionId?: string;

  @ApiPropertyOptional({
    description:
      'Вместе с условиями выбранной специализации и направления вернуть общие: они действуют там, где нет более точных',
  })
  @Omittable()
  @QueryBoolean()
  includeCommon?: boolean;

  @ApiPropertyOptional({ enum: SCHEMES })
  @Omittable()
  @IsIn(SCHEMES)
  scheme?: PaymentTermFields['scheme'];

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  workUnitId?: string;
}

export class ApplicablePaymentTermQueryDto implements ApplicablePaymentTermQuery {
  @ApiProperty({ enum: ['PER_PROJECT', 'PER_UNIT', 'MANUAL'] })
  @IsIn(['PER_PROJECT', 'PER_UNIT', 'MANUAL'])
  scheme!: ApplicablePaymentTermQuery['scheme'];

  @ApiProperty() @IsUUID() specializationId!: string;
  @ApiProperty() @IsUUID() directionId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  workUnitId?: string;

  @ApiPropertyOptional({ example: '45.000' })
  @IsOptional()
  @Matches(/^\d{1,9}(\.\d{1,3})?$/)
  volume?: string;

  @ApiProperty({ example: '2026-12-08' })
  @IsBusinessDate()
  date!: string;
}
