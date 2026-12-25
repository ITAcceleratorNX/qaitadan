import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text, NullableText } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type {
  ComplexityFields,
  ProjectFields,
  TeamDecision,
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
  @ApiPropertyOptional() @Omittable() @IsUUID() responsibleUserId?: string;
}
export class ProjectComplexityDto
  extends VersionDto
  implements ComplexityFields
{
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Уровень шкалы направления; null — «Не определена»',
  })
  @IsOptional()
  @IsUUID()
  complexityLevelId!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  comment?: string | null;
}
export class ConfirmTeamDto extends VersionDto implements TeamDecision {
  @ApiPropertyOptional({
    type: [String],
    description: 'Кандидаты из подбора, которые становятся участниками',
  })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  accept?: string[];
  @ApiPropertyOptional({
    type: [String],
    description: 'Кандидаты из подбора, которых не берут в проект',
  })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID('all', { each: true })
  reject?: string[];
}
export class ProjectHistoryQueryDto {
  @ApiPropertyOptional()
  @Omittable()
  @Matches(/^[1-9]\d{0,17}$/)
  after?: string;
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
export class ProjectVolumesQueryDto {
  @ApiPropertyOptional({ description: 'Период; без него — последний' })
  @Omittable()
  @IsUUID()
  periodId?: string;
}
export class TeamQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Договорный период, за который показать готовность к расчёту; без него — последний',
  })
  @Omittable()
  @IsUUID()
  periodId?: string;
}
export class TeamCandidatesQueryDto extends PageQueryDto {
  @ApiProperty({ description: 'Роль в проекте, на которую подбирают' })
  @IsUUID()
  projectRoleId!: string;
}
