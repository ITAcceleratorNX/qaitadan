import { IsInstant } from '../../../../platform/time/is-instant.decorator';
import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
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
  EditTask,
  SubmitTask,
  SubmissionItemInput,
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
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Назначение исполнителя. Без него выбирается единственное действующее с распределением позиции',
  })
  @IsOptional()
  @IsUUID()
  assignmentId?: string | null;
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
export class EditTaskDto extends VersionDto implements EditTask {
  @ApiPropertyOptional() @Omittable() @Text(300) title?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(4000)
  description?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsInstant()
  dueAt?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'План в единицах задачи; у учитываемой задачи обязателен и не больше доступного',
  })
  @IsOptional()
  @IsPositiveDecimal({ integer: 11, fraction: 3 })
  plannedVolume?: string | null;
}
export class TaskOptionsQueryDto {
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() dealId?: string;
  @ApiPropertyOptional({ description: 'Период проекта; без него — последний' })
  @Omittable()
  @IsUUID()
  periodId?: string;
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
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  comment?: string | null;
}
export class SubmissionItemDto implements SubmissionItemInput {
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(300)
  title?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUrl({ protocols: ['https'], require_protocol: true })
  link?: string | null;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 1,
    description: 'Длительность ролика в секундах',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(86400)
  durationSeconds?: number | null;
}
/** Версия результата (ADR-28 D3). */
export class SubmitTaskDto extends VersionDto implements SubmitTask {
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(4000)
  result?: string | null;
  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUrl({ protocols: ['https'], require_protocol: true }, { each: true })
  links?: string[];
  @ApiPropertyOptional({
    description: 'Сданное количество в единице задачи; без единицы — 0',
  })
  @Omittable()
  @Matches(/^\d{1,11}(\.\d{1,3})?$/)
  quantity?: string;
  @ApiPropertyOptional({ type: [SubmissionItemDto], maxItems: 200 })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => SubmissionItemDto)
  items?: SubmissionItemDto[];
  @ApiPropertyOptional({ type: [String], maxItems: 20 })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('all', { each: true })
  fileIds?: string[];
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
