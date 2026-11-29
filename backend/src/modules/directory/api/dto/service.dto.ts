import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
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
} from 'class-validator';
import { Type } from 'class-transformer';
import { ServiceType } from '@prisma/client';

export class CreateServiceDto {
  @ApiProperty({ example: 'SMM-ведение' })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiProperty({ enum: ServiceType, example: ServiceType.MONTHLY })
  @IsEnum(ServiceType)
  type!: ServiceType;

  @ApiProperty({ example: 150000, minimum: 0 })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  unitPrice!: number;

  @ApiProperty({ example: 'месяц' })
  @IsString()
  @IsNotEmpty()
  billingUnit!: string;

  @ApiPropertyOptional({ example: '8 Reels в месяц' })
  @IsOptional()
  @IsString()
  workScope?: string | null;

  @ApiPropertyOptional({ description: 'Employee responsible for this service' })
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

export class UpdateServiceDto extends PartialType(CreateServiceDto) {}
