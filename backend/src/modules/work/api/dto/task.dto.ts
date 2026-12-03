import { IsInstant } from '../../../../platform/time/is-instant.decorator';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { enumCodes } from '../../../directory';
import { PageQueryDto } from '../../../../platform/http/page';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text, NullableText } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type {
  NewTask,
  TaskFilter,
  AcceptTask,
} from '../../application/task.types';
import type { TaskType, TaskStatus } from '../../domain/task-policy';
export class NewTaskDto implements NewTask {
  @ApiProperty() @Text(300) title!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(4000)
  description?: string | null;
  @ApiPropertyOptional({ enum: enumCodes('taskType') })
  @Omittable()
  @IsIn(enumCodes('taskType'))
  type: TaskType = 'GENERAL';
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  projectId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  dealId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  projectPeriodId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  scopeItemId?: string | null;
  @ApiProperty() @IsUUID() assigneeEmployeeId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsInstant()
  dueAt?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal({ integer: 11, fraction: 3 })
  plannedVolume?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;
}
export class TaskQueryDto extends PageQueryDto implements TaskFilter {
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() dealId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() assigneeEmployeeId?: string;
  @ApiPropertyOptional({ enum: enumCodes('taskStatus') })
  @Omittable()
  @IsIn(enumCodes('taskStatus'))
  status?: TaskStatus;
}
export class AcceptTaskDto extends VersionDto implements AcceptTask {
  @ApiPropertyOptional()
  @Omittable()
  @Matches(/^\d{1,11}(\.\d{1,3})?$/)
  acceptedVolume?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  comment?: string | null;
}
export class TaskReasonDto extends VersionDto {
  @ApiProperty() @Text(2000) reason!: string;
}
export class TaskReworkDto extends VersionDto {
  @ApiProperty() @Text(2000) comment!: string;
}
export class TaskTransferDto extends VersionDto {
  @ApiProperty() @IsUUID() assignerUserId!: string;
}

export class TaskHistoryQueryDto extends OmitType(PageQueryDto, [
  'page',
] as const) {
  @ApiPropertyOptional() @Omittable() @IsUUID() after?: string;
}
