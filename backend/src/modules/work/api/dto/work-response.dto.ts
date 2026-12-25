import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
export class TaskContextResponse {
  @ApiProperty() id!: string;
  @ApiProperty() type!: string;
  @ApiProperty() title!: string;
  @ApiProperty({
    description:
      'Проект задачи можно открыть: иначе он показывается без ссылки',
  })
  linked!: boolean;
}
export class TaskAcceptanceResponse {
  @ApiProperty() id!: string;
  @ApiProperty() taskId!: string;
  @ApiProperty() acceptedById!: string;
  @ApiProperty() acceptedAt!: Date;
  @ApiProperty() acceptedVolume!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) scopeItemId!: string | null;
  @ApiProperty() employeeId!: string;
  @ApiProperty({ type: String, nullable: true }) projectPeriodId!:
    string | null;
  @ApiProperty({ description: 'Принятая версия результата' })
  submissionId!: string;
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Закреплённая версия условий оплаты; null — «Не согласована»',
  })
  paymentTermId!: string | null;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
}
export class TaskSubmissionItemResponse {
  @ApiProperty() position!: number;
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty({ type: 'integer', nullable: true })
  durationSeconds!: number | null;
}
export class TaskFileResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fileName!: string;
  @ApiProperty({ type: String, nullable: true }) mimeType!: string | null;
  @ApiProperty({ type: 'integer', nullable: true }) sizeBytes!: number | null;
}
export class TaskSubmissionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() taskId!: string;
  @ApiProperty({ description: 'Номер версии: 1, 2, …' }) seqNo!: number;
  @ApiProperty() employeeId!: string;
  @ApiProperty() submittedById!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Основание, если версию внёс постановщик за исполнителя без учётной записи',
  })
  onBehalfReason!: string | null;
  @ApiProperty() submittedAt!: Date;
  @ApiProperty({ type: String, nullable: true }) result!: string | null;
  @ApiProperty({ type: [String] }) links!: string[];
  @ApiProperty() quantity!: string;
  @ApiProperty({ type: [TaskSubmissionItemResponse] })
  items!: TaskSubmissionItemResponse[];
  @ApiProperty({ type: [TaskFileResponse] }) files!: TaskFileResponse[];
}
export class TaskResponse {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ enum: enumCodes('taskType') }) type!: string;
  @ApiProperty({ enum: enumCodes('taskStatus') }) status!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) dealId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectPeriodId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) scopeItemId!: string | null;
  @ApiProperty() assignerUserId!: string;
  @ApiProperty() assignerName!: string;
  @ApiProperty() assigneeEmployeeId!: string;
  @ApiProperty() assigneeName!: string;
  @ApiProperty({
    description:
      'У исполнителя есть учётная запись; без неё версию вносит постановщик',
  })
  assigneeHasAccount!: boolean;
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty({ type: String, nullable: true }) plannedVolume!: string | null;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: Date, nullable: true }) dueAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) submittedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) acceptedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) cancelledAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty() context!: TaskContextResponse;
  @ApiProperty({ type: TaskAcceptanceResponse, nullable: true })
  acceptance!: TaskAcceptanceResponse | null;
}
/** Карточка задачи: та же задача и подсказка, доступная не каждому. */
export class TaskCardResponse extends TaskResponse {
  @ApiProperty({
    description:
      'Постановщик выбыл или не участвует в проекте: текущий пользователь может взять задачу себе',
  })
  canTakeOver!: boolean;
}
export class TaskHistoryResponse {
  @ApiProperty() id!: string;
  @ApiProperty() taskId!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty({ type: String, nullable: true }) fromStatus!: string | null;
  @ApiProperty() toStatus!: string;
  @ApiProperty() changedById!: string;
  @ApiProperty() changedAt!: Date;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty({ type: String, nullable: true }) submissionId!: string | null;
}
export class DeletedTaskResponse {
  @ApiProperty() id!: string;
  @ApiProperty() deleted!: boolean;
}
export class EventParticipantResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) userId!: string | null;
  @ApiProperty({ type: String, nullable: true }) employeeId!: string | null;
  @ApiProperty({ type: String, nullable: true }) contactId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Имя сотрудника или пользователя; у контакта клиента — null',
  })
  name!: string | null;
}
export class EventResponse {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty({ type: String, nullable: true }) projectName!: string | null;
  @ApiProperty({
    description:
      'Проект события можно открыть: иначе он показывается без ссылки',
  })
  projectLinked!: boolean;
  @ApiProperty({ enum: enumCodes('eventType') }) type!: string;
  @ApiProperty({ enum: enumCodes('eventStatus') }) status!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) dealId!: string | null;
  @ApiProperty() startsAt!: Date;
  @ApiProperty({ type: Date, nullable: true }) endsAt!: Date | null;
  @ApiProperty({ description: 'Событие на целый день' }) allDay!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date',
    description: 'Первый день события на целый день',
  })
  startsOn!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date',
    description: 'Последний день события на целый день, включительно',
  })
  endsOn!: string | null;
  @ApiProperty({ type: String, nullable: true }) locationOrUrl!: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Задача выезда' })
  taskId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Согласующий выезда',
  })
  approverUserId!: string | null;
  @ApiProperty({ type: String, nullable: true }) approvedById!: string | null;
  @ApiProperty({ type: Date, nullable: true }) approvedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) cancelReason!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty() createdById!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: [EventParticipantResponse] })
  participants!: EventParticipantResponse[];
}
export class ChannelResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) dealId!: string | null;
  @ApiProperty({ enum: enumCodes('channelProvider') }) provider!: string;
  @ApiProperty({ type: String, nullable: true }) externalId!: string | null;
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
  @ApiProperty() version!: number;
}
export class TaskOptionAllocationResponse {
  @ApiProperty() assignmentId!: string;
  @ApiProperty() scopeItemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Персональный план',
  })
  allocated!: string | null;
  @ApiProperty() accepted!: string;
  @ApiProperty({ description: 'В работе' }) reserved!: string;
  @ApiProperty({ description: 'Доступно для постановки' }) available!: string;
}
export class TaskOptionResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ type: [TaskOptionAllocationResponse] })
  allocations!: TaskOptionAllocationResponse[];
}
export class TaskCommentResponse {
  @ApiProperty() id!: string;
  @ApiProperty() taskId!: string;
  @ApiProperty() authorId!: string;
  @ApiProperty() authorName!: string;
  @ApiProperty() body!: string;
  @ApiProperty() createdAt!: Date;
}
export class TaskFileDownloadResponse {
  @ApiProperty() fileName!: string;
  @ApiProperty() mimeType!: string;
  @ApiProperty() base64!: string;
}
export class TaskFieldChangeResponse {
  @ApiProperty() field!: string;
  @ApiProperty({ type: String, nullable: true }) from!: string | null;
  @ApiProperty({ type: String, nullable: true }) to!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  fromLabel?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  toLabel?: string | null;
}
export class TaskTimelineEntryResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['STATUS', 'COMMENT', 'CHANGE'] })
  kind!: 'STATUS' | 'COMMENT' | 'CHANGE';
  @ApiProperty() at!: Date;
  @ApiProperty({ type: String, nullable: true }) actorUserId!: string | null;
  @ApiProperty({ type: String, nullable: true }) actorName!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  fromStatus?: string | null;
  @ApiPropertyOptional() toStatus?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  comment?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  submissionId?: string | null;
  @ApiPropertyOptional() body?: string;
  @ApiPropertyOptional({ type: [TaskFieldChangeResponse] })
  changes?: TaskFieldChangeResponse[];
}
