import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type {
  AssignmentFields,
  ScopeLink,
} from '../../application/project.types';
export class AssignmentDto extends VersionDto implements AssignmentFields {
  @ApiProperty() @IsUUID() employeeId!: string;
  @ApiProperty() @IsUUID() projectRoleId!: string;
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() validFrom?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  validTo?: string | null;
}
export class EndAssignmentDto extends VersionDto {
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() endsOn?: string;
  @ApiPropertyOptional({ enum: ['REMOVED', 'COMPLETED'], default: 'REMOVED' })
  @Omittable()
  @IsIn(['REMOVED', 'COMPLETED'])
  reason: 'REMOVED' | 'COMPLETED' = 'REMOVED';
}
export class ScopeAssignmentDto extends VersionDto implements ScopeLink {
  @ApiProperty() @IsUUID() scopeItemId!: string;
  @ApiProperty() @IsUUID() assignmentId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal({ integer: 9, fraction: 3 })
  plannedVolume?: string | null;
}
