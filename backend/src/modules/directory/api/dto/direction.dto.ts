import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Trim, TrimToNull } from '../../../../platform/http/trim.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import {
  CreateReferenceDto,
  MAX_NAME_LENGTH,
} from '../../../../platform/reference-data';
import type { ComplexityLevelFields } from '../../application/complexity-levels.service';
import type { NewDirection } from '../../application/directions.service';
import {
  TEAM_ASSIGNMENT_MODES,
  type TeamAssignmentMode,
} from '../../domain/direction-policy';

/** Форматы совпадают с CHECK в БД. */
const COLOR = /^#[0-9A-F]{6}$/;
const CONTRACT_PREFIX = /^[A-Z][A-Z0-9]{1,9}$/;
const MAX_LEAD_DAYS = 60;
const MAX_CRITERIA_LENGTH = 1000;

export class CreateDirectionDto
  extends CreateReferenceDto
  implements NewDirection
{
  @ApiProperty({ example: '#7C3AED', description: 'Цвет в формате #RRGGBB' })
  @Matches(COLOR)
  color!: string;

  @ApiProperty({
    example: 'PRD',
    description:
      'Начало номера договора, например PRD-2026-0001: от 2 до 10 латинских букв и цифр',
  })
  @Matches(CONTRACT_PREFIX)
  contractNumberPrefix!: string;

  @ApiProperty({ description: 'Нужна ли стратсессия' })
  @IsBoolean()
  requiresStrategySession!: boolean;

  @ApiProperty({ enum: TEAM_ASSIGNMENT_MODES })
  @IsIn(TEAM_ASSIGNMENT_MODES)
  teamAssignmentMode!: TeamAssignmentMode;

  @ApiProperty({
    description: 'Роль в проекте, которая отвечает за пролонгацию',
  })
  @IsUUID()
  prolongationOwnerRoleId!: string;

  @ApiPropertyOptional({
    default: 5,
    minimum: 1,
    maximum: MAX_LEAD_DAYS,
    description: 'За сколько дней до конца периода начинать пролонгацию',
  })
  @Omittable()
  @IsInt()
  @Min(1)
  @Max(MAX_LEAD_DAYS)
  prolongationLeadDays?: number;
}

/** Код не меняется; null недопустим ни в одном поле. */
export class UpdateDirectionDto extends PartialType(
  OmitType(CreateDirectionDto, ['code']),
  { skipNullProperties: false },
) {}

export class UpdateComplexityLevelDto implements ComplexityLevelFields {
  @ApiPropertyOptional({ example: 'Средний' })
  @Omittable()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name?: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Как определить этот уровень; null или пустая строка — очистить',
  })
  @IsOptional()
  @TrimToNull()
  @IsString()
  @MaxLength(MAX_CRITERIA_LENGTH)
  criteria?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '1.25',
    description: 'Число строкой; null — очистить',
  })
  @IsOptional()
  @IsPositiveDecimal({ integer: 3, fraction: 4 })
  coefficient?: string | null;
}
