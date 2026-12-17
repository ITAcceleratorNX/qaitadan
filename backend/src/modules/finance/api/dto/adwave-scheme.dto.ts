import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import {
  ADWAVE_GRADES,
  ADWAVE_ROLES,
  ADWAVE_STATES,
  PROJECT_COMPONENTS,
  type AdwaveGrade,
  type AdwaveRole,
} from '../../domain/adwave-scheme';

export class ValuesDto {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  amount?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsString()
  percent?: string | null;
}
export class ComponentDto extends ValuesDto {
  @ApiProperty() @Text(32) code!: string;
  @ApiProperty({ enum: [...ADWAVE_STATES] })
  @IsIn(ADWAVE_STATES)
  state!: (typeof ADWAVE_STATES)[number];
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  serviceId?: string | null;
}
export class TierDto extends ValuesDto {
  @ApiProperty() @IsInt() @Min(0) @Max(2147483647) lower!: number;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(2147483647)
  upper?: number | null;
}
export class SchemeDto {
  @ApiProperty() @Text(200) name!: string;
  @ApiProperty({ enum: [...ADWAVE_ROLES] })
  @IsIn(ADWAVE_ROLES)
  roleCode!: AdwaveRole;
  @ApiPropertyOptional({ enum: [...ADWAVE_GRADES], nullable: true })
  @IsOptional()
  @IsIn(ADWAVE_GRADES)
  grade?: AdwaveGrade | null;
  @ApiProperty({ type: String, format: 'date' })
  @IsBusinessDate()
  validFrom!: string;
  @ApiProperty() @Text(500) reason!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  sourceId?: string | null;
  @ApiPropertyOptional({ description: 'Каждый N-й период клиента', default: 3 })
  @Omittable()
  @IsInt()
  @Min(1)
  @Max(24)
  bonusStep?: number;
  @ApiProperty({ type: [ComponentDto] })
  @IsArray()
  @ArrayMaxSize(PROJECT_COMPONENTS.length)
  @ValidateNested({ each: true })
  @Type(() => ComponentDto)
  components!: ComponentDto[];
  @ApiProperty({ type: [TierDto] })
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => TierDto)
  tiers!: TierDto[];
}
export class EditSchemeDto extends IntersectionType(SchemeDto, VersionDto) {}
export class SchemeActionDto extends VersionDto {
  @ApiProperty() @Text(500) reason!: string;
}
const STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export class SchemeFilterDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: [...ADWAVE_ROLES] })
  @IsOptional()
  @IsIn(ADWAVE_ROLES)
  roleCode?: AdwaveRole;
  @ApiPropertyOptional({ enum: [...ADWAVE_GRADES] })
  @IsOptional()
  @IsIn(ADWAVE_GRADES)
  grade?: AdwaveGrade;
  @ApiPropertyOptional({ enum: [...STATUSES] })
  @IsOptional()
  @IsIn(STATUSES)
  status?: (typeof STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsBusinessDate() date?: string;
}
export class SchemeResponse extends SchemeDto {
  @ApiProperty() id!: string;
  @ApiProperty() declare bonusStep: number;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ enum: [...STATUSES] }) status!: (typeof STATUSES)[number];
  @ApiProperty({ type: String, nullable: true }) validTo!: string | null;
  @ApiProperty() directionId!: string;
  @ApiProperty() projectRoleId!: string;
}
