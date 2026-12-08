import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type {
  PackageFields,
  PackageItemFields,
} from '../../application/packages.service';
import { type EnumCode, enumCodes } from '../../domain/enum-labels';
import {
  CatalogFieldsDto,
  MAX_CATALOG_NAME_LENGTH,
  MAX_WORK_SCOPE_LENGTH,
  QUANTITY,
  VOLUME,
} from './catalog.dto';

const ITEM_SOURCES = enumCodes('packageItemSource');
const MAX_ITEMS = 100;

export class PackageItemDto implements PackageItemFields {
  @ApiProperty({ enum: ITEM_SOURCES })
  @IsIn(ITEM_SOURCES)
  source!: EnumCode<'packageItemSource'>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Услуга: обязательна для CATALOG, для MANUAL её быть не может',
  })
  @IsOptional()
  @IsUUID()
  serviceId?: string | null;

  @ApiProperty({ example: 'SMM-ведение' })
  @Text(MAX_CATALOG_NAME_LENGTH)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '8 Reels в месяц',
  })
  @NullableText(MAX_WORK_SCOPE_LENGTH)
  workScope?: string | null;

  @ApiPropertyOptional({
    example: '1',
    default: '1',
    description: 'Число строкой',
  })
  @Omittable()
  @IsPositiveDecimal(QUANTITY)
  quantity?: string;

  @ApiProperty({ example: '150000.00', description: 'Цена в тенге, строкой' })
  @IsMoney()
  unitPrice!: string;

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
  volume?: string | null;
}

export class CreatePackageDto
  extends CatalogFieldsDto
  implements PackageFields
{
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '400000.00',
    description: 'Цена в тенге, строкой. Не обязана совпадать с суммой позиций',
  })
  @IsOptional()
  @IsMoney()
  price?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date' })
  @Omittable()
  @IsBusinessDate()
  priceValidFrom?: string;

  @ApiProperty({
    type: [PackageItemDto],
    description:
      'Весь состав в нужном порядке: при изменении заменяет прежний. Нужна хотя бы одна позиция',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ITEMS)
  @ValidateNested({ each: true })
  @Type(() => PackageItemDto)
  items!: PackageItemDto[];
}

export class UpdatePackageDto extends IntersectionType(
  PartialType(CreatePackageDto, { skipNullProperties: false }),
  VersionDto,
) {}
