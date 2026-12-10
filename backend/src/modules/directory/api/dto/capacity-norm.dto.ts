import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsUUID, IsInt, Min, Max } from 'class-validator';
import { NullableText } from '../../../../platform/http/text.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { StatusPageQueryDto } from '../../../../platform/http/page';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type {
  CapacityNormFilter,
  NewCapacityNorm,
} from '../../application/capacity-norms.service';
import { type EnumCode, enumCodes } from '../../domain/enum-labels';
import { VOLUME } from './catalog.dto';

const METRICS = enumCodes('capacityMetric');

export class CreateCapacityNormDto implements NewCapacityNorm {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  specializationId?: string | null;
  @ApiPropertyOptional({ enum: enumCodes('capacityLevel'), nullable: true })
  @IsOptional()
  @IsIn(enumCodes('capacityLevel'))
  level?: EnumCode<'capacityLevel'> | null;
  @ApiPropertyOptional({
    enum: enumCodes('capacityContext'),
    default: 'EMPLOYEE',
  })
  @Omittable()
  @IsIn(enumCodes('capacityContext'))
  context?: EnumCode<'capacityContext'>;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  periodCount?: number | null;
  @ApiPropertyOptional({
    enum: enumCodes('capacityPeriodUnit'),
    nullable: true,
  })
  @IsOptional()
  @IsIn(enumCodes('capacityPeriodUnit'))
  periodUnit?: EnumCode<'capacityPeriodUnit'> | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  minValue?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  maxValue?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 2000 })
  @NullableText(2000)
  comment?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Роль в проекте. Нужна она, сотрудник или оба',
  })
  @IsOptional()
  @IsUUID()
  projectRoleId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Сотрудник: личный норматив важнее норматива роли',
  })
  @IsOptional()
  @IsUUID()
  employeeId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Направление; null — во всех',
  })
  @IsOptional()
  @IsUUID()
  directionId?: string | null;

  @ApiProperty({ enum: METRICS, example: 'UNITS_PER_MONTH' })
  @IsIn(METRICS)
  metric!: EnumCode<'capacityMetric'>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Единица объёма работ; для MAX_ACTIVE_PROJECTS не указывается',
  })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '30',
    description:
      'Ориентир строкой, либо minValue/maxValue, либо только comment. Для MAX_ACTIVE_PROJECTS — целое',
  })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  value?: string | null;

  @ApiProperty({
    example: '2026-12-01',
    description: 'Прежний такой же норматив закончится накануне',
  })
  @IsBusinessDate()
  validFrom!: string;
}

export class CapacityNormQueryDto
  extends StatusPageQueryDto
  implements CapacityNormFilter
{
  @ApiPropertyOptional({ enum: METRICS })
  @Omittable()
  @IsIn(METRICS)
  metric?: EnumCode<'capacityMetric'>;
  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  workUnitId?: string;

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  specializationId?: string;
  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  directionId?: string;
  @ApiPropertyOptional({ enum: enumCodes('capacityContext') })
  @Omittable()
  @IsIn(enumCodes('capacityContext'))
  context?: EnumCode<'capacityContext'>;
  @ApiPropertyOptional({ enum: enumCodes('capacityLevel') })
  @Omittable()
  @IsIn(enumCodes('capacityLevel'))
  level?: EnumCode<'capacityLevel'>;
  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  projectRoleId?: string;

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({
    enum: ['BASE', 'PERSONAL'],
    description: 'BASE — общие нормативы без сотрудника, PERSONAL — личные',
  })
  @Omittable()
  @IsIn(['BASE', 'PERSONAL'])
  kind?: 'BASE' | 'PERSONAL';

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Только нормативы, которые действуют в этот день',
  })
  @Omittable()
  @IsBusinessDate()
  date?: string;
}

/** Input for resolving an employee's applicable capacity norm on a date. */
export class ApplicableCapacityNormQueryDto {
  @ApiProperty()
  @IsUUID()
  employeeId!: string;

  @ApiProperty()
  @IsUUID()
  specializationId!: string;

  @ApiProperty()
  @IsUUID()
  directionId!: string;

  @ApiProperty({ enum: METRICS })
  @IsIn(METRICS)
  metric!: EnumCode<'capacityMetric'>;

  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string;

  @ApiPropertyOptional({ enum: enumCodes('capacityLevel'), nullable: true })
  @IsOptional()
  @IsIn(enumCodes('capacityLevel'))
  level?: EnumCode<'capacityLevel'>;

  @ApiProperty({ enum: enumCodes('capacityContext') })
  @IsIn(enumCodes('capacityContext'))
  context!: EnumCode<'capacityContext'>;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  // Параметр адреса приходит строкой
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  periodCount?: number;

  @ApiPropertyOptional({ enum: enumCodes('capacityPeriodUnit') })
  @IsOptional()
  @IsIn(enumCodes('capacityPeriodUnit'))
  periodUnit?: EnumCode<'capacityPeriodUnit'>;

  @ApiProperty({ example: '2026-12-08' })
  @IsBusinessDate()
  date!: string;
}

export class CreateCapacityNormVersionDto extends PickType(
  CreateCapacityNormDto,
  ['value', 'minValue', 'maxValue', 'comment', 'validFrom'] as const,
) {}
