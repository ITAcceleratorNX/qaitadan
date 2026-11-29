import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PackageItemSource } from '@prisma/client';

export class PackageItemDto {
  @ApiProperty({ enum: PackageItemSource })
  @IsEnum(PackageItemSource)
  source!: PackageItemSource;

  @ApiPropertyOptional({
    description: 'Required when source=CATALOG',
  })
  @ValidateIf((o: PackageItemDto) => o.source === PackageItemSource.CATALOG)
  @IsUUID()
  serviceId?: string;

  @ApiProperty({ example: 'SMM-ведение' })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiPropertyOptional({ example: '8 Reels в месяц' })
  @IsOptional()
  @IsString()
  workScope?: string | null;

  @ApiPropertyOptional({ example: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  quantity?: number;

  @ApiProperty({ example: 150000, minimum: 0 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice!: number;
}

export class CreatePackageDto {
  @ApiProperty({ example: 'Старт SMM' })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiProperty({ example: 400000, minimum: 0 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  price!: number;

  @ApiProperty({ type: [PackageItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PackageItemDto)
  items!: PackageItemDto[];

  @ApiPropertyOptional({ description: 'Employee responsible for this package' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  responsibleEmployeeId?: string | null;

  @ApiPropertyOptional({
    example: '2026-01-01',
    description: 'Valid from (inclusive)',
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsDateString()
  validFrom?: string | null;

  @ApiPropertyOptional({
    example: '2026-12-31',
    description: 'Valid until (inclusive)',
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsDateString()
  validTo?: string | null;
}

export class UpdatePackageDto extends PartialType(CreatePackageDto) {
  @ApiPropertyOptional({ type: [PackageItemDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PackageItemDto)
  override items?: PackageItemDto[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  override name?: string;
}

export class UpdatePackageItemDto {
  @ApiPropertyOptional({ enum: PackageItemSource })
  @IsOptional()
  @IsEnum(PackageItemSource)
  source?: PackageItemSource;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  serviceId?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  workScope?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  quantity?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice?: number;
}
