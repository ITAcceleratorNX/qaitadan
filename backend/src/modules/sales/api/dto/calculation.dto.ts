import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type { ResourceRequest } from '../../../finance';
import type {
  CalculationFields,
  CalculationPick,
} from '../../application/calculation.store';

const VOLUME = { integer: 9, fraction: 3 };
export class CalculationPickDto implements CalculationPick {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  serviceId?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Пакет раскрывается в услуги; повторный выбор объём не удваивает',
  })
  @IsOptional()
  @IsUUID()
  packageId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  volume?: string | null;
}
export class CalculationResourceDto implements ResourceRequest {
  @ApiProperty() @IsUUID() projectRoleId!: string;
  @ApiProperty({ minimum: 1, maximum: 100 })
  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;
  @ApiProperty() @IsBoolean() participates!: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Плановый объём для сдельной ставки',
  })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  units?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Сумма для ручной ставки',
  })
  @IsOptional()
  @IsMoney()
  manualAmount?: string | null;
}
export class CalculationFieldsDto implements CalculationFields {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Цена проекта для клиента, KZT. Итоги считает сервер',
  })
  @IsOptional()
  @IsMoney()
  price?: string | null;
  @ApiProperty({ type: [CalculationPickDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CalculationPickDto)
  services!: CalculationPickDto[];
  @ApiProperty({ type: [CalculationResourceDto] })
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CalculationResourceDto)
  resources!: CalculationResourceDto[];
}
/** Черновик заменяется целиком, под одной версией. */
export class ReplaceCalculationDto extends IntersectionType(
  CalculationFieldsDto,
  VersionDto,
) {}
