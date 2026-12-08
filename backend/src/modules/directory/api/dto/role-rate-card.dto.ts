import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Matches,
  Min,
} from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { StatusPageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type { BaseRateFields } from '../../application/role-rate-cards.service';

const SCHEMES = [
  'FIXED',
  'PER_PROJECT',
  'FIXED_PLUS_PER_PROJECT',
  'PER_UNIT',
  'MANUAL',
] as const;

export class RateTierDto {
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
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  rate!: string;
}

export class CreateRoleRateCardDto implements BaseRateFields {
  @ApiProperty() @IsUUID() specializationId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  directionId?: string | null;
  @ApiProperty({ enum: SCHEMES })
  @IsIn(SCHEMES)
  scheme!: BaseRateFields['scheme'];
  @ApiPropertyOptional({ type: String, nullable: true, example: '400000.00' })
  @IsOptional()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  baseSalary?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(2147483647)
  plannedProjectsPerPerson?: number | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  ratePerProject?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;
  @ApiPropertyOptional({ type: [RateTierDto] })
  @IsOptional()
  tiers?: RateTierDto[];
  @ApiProperty({ example: '2026-12-01' }) @IsBusinessDate() validFrom!: string;
  @ApiProperty({ maxLength: 1000 }) @Text(1000) reason!: string;
}

export class CreateRoleRateCardVersionDto extends OmitType(
  CreateRoleRateCardDto,
  ['specializationId', 'directionId'] as const,
) {}

export class RoleRateCardQueryDto extends StatusPageQueryDto {
  @ApiPropertyOptional() @Omittable() @IsUUID() specializationId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional({ example: '2026-12-01' })
  @Omittable()
  @IsBusinessDate()
  date?: string;
}

export class ArchiveRoleRateCardDto {
  @ApiProperty({ maxLength: 1000 })
  @Text(1000)
  reason!: string;
}
