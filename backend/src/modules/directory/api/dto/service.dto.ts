import { Omittable } from '../../../../platform/http/omittable.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PartialType,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type { ServiceFields } from '../../application/services.service';
import { type EnumCode, enumCodes } from '../../domain/enum-labels';
import { CatalogFieldsDto, MAX_WORK_SCOPE_LENGTH, VOLUME } from './catalog.dto';

const SERVICE_TYPES = enumCodes('serviceType');
const MAX_BILLING_UNIT_LENGTH = 50;

export class CreateServiceDto
  extends CatalogFieldsDto
  implements ServiceFields
{
  @ApiProperty({ enum: SERVICE_TYPES, example: 'MONTHLY' })
  @IsIn(SERVICE_TYPES)
  type!: EnumCode<'serviceType'>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '150000.00',
    description: 'Цена в тенге; null — не задана, 0 — явно бесплатно',
  })
  @IsOptional()
  @IsMoney()
  unitPrice?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date' })
  @Omittable()
  @IsBusinessDate()
  priceValidFrom?: string;

  @ApiPropertyOptional({ type: [String], maxItems: 100, uniqueItems: true })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  specializationIds?: string[];

  @ApiProperty({ example: 'месяц', description: 'За что указана цена' })
  @Text(MAX_BILLING_UNIT_LENGTH)
  billingUnit!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '8 Reels в месяц',
  })
  @NullableText(MAX_WORK_SCOPE_LENGTH)
  workScope?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Единица работ, в которой считается объём',
  })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '8',
    description: 'Плановый объём, число строкой; нужна единица работ',
  })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  baseVolume?: string | null;
}

export class UpdateServiceDto extends IntersectionType(
  PartialType(CreateServiceDto, { skipNullProperties: false }),
  VersionDto,
) {}
