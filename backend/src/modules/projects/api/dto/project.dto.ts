import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text, NullableText } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type {
  ProjectFields,
  CreateProject,
  ProjectFilter,
  ProlongationFields,
} from '../../application/project.types';
import type { ProjectStatus, PeriodDates } from '../../domain/project-policy';
export class ProjectFieldsDto implements ProjectFields {
  @ApiPropertyOptional() @Omittable() @Text(200) name?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  description?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  complexityLevelId?: string | null;
}
export class CreateProjectDto
  extends ProjectFieldsDto
  implements CreateProject
{
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() startsOn?: string;
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() endsOn?: string;
}
export class UpdateProjectDto extends IntersectionType(
  ProjectFieldsDto,
  VersionDto,
) {}
export class ProjectListDto extends PageQueryDto implements ProjectFilter {
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional({ enum: enumCodes('projectStatus') })
  @Omittable()
  @IsIn(enumCodes('projectStatus'))
  status?: ProjectStatus;
}
export class ProjectStatusDto extends VersionDto {
  @ApiProperty({ enum: enumCodes('projectStatus') })
  @IsIn(enumCodes('projectStatus'))
  status!: ProjectStatus;
}
export class PeriodDatesDto extends VersionDto implements PeriodDates {
  @ApiProperty() @IsBusinessDate() startsOn!: string;
  @ApiProperty() @IsBusinessDate() endsOn!: string;
}
export class ProlongationDto extends VersionDto implements ProlongationFields {
  @ApiProperty({ enum: ['EXTENDED', 'NOT_EXTENDED', 'NOT_APPLICABLE'] })
  @IsIn(['EXTENDED', 'NOT_EXTENDED', 'NOT_APPLICABLE'])
  result!: ProlongationFields['result'];
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  refusalReasonId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  comment?: string | null;
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() startsOn?: string;
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() endsOn?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() contractVersionId?: string;
}
export class ScopeItemQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @Omittable() @IsUUID() periodId?: string;
}
