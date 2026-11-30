import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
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
import { EmployeeCategory } from '@prisma/client';
import { StatusListQueryDto } from '../../../../platform/http/list-query.dto';

export class CreateEmployeeDto {
  @ApiProperty({ example: 'Айгуль Нурланова' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ enum: EmployeeCategory, example: EmployeeCategory.STAFF })
  @IsEnum(EmployeeCategory)
  category!: EmployeeCategory;

  @ApiProperty({
    type: [String],
    example: ['SMM', 'Контент'],
    description: 'Specialization names; created on the fly if missing',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  specializations!: string[];

  @ApiPropertyOptional({
    example: 250000,
    minimum: 0,
    description: 'Только с правом compensation.write',
  })
  @ValidateIf((_, value) => value !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  baseRate?: number;

  @ApiPropertyOptional({
    example: 'месяц',
    description: 'Только с правом compensation.write',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  rateUnit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  position?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  email?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  phone?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string | null;

  @ApiPropertyOptional({ description: 'CRM user managing this performer' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsUUID()
  managerUserId?: string | null;
}

export class UpdateEmployeeDto extends PartialType(CreateEmployeeDto) {
  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  override specializations?: string[];
}

export class EmployeeListQueryDto extends StatusListQueryDto {
  @ApiPropertyOptional({ enum: EmployeeCategory })
  @IsOptional()
  @IsEnum(EmployeeCategory)
  category?: EmployeeCategory;
}
