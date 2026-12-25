import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
export class ScopeItemResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: enumCodes('serviceType') }) billingType!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) plannedVolume!: string | null;
  @ApiPropertyOptional() completedVolume?: string;
  @ApiPropertyOptional({
    description:
      'Распределено исполнителям (максимум одновременно); только тем, кто видит весь объём',
  })
  allocatedVolume?: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Нераспределённый остаток; null — у позиции нет объёма',
  })
  unallocatedVolume?: string | null;
  @ApiProperty() quantity!: string;
  @ApiPropertyOptional() unitPrice?: string;
  @ApiPropertyOptional() totalPrice?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) serviceId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) packageId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) contractItemId?:
    string | null;
}
export class ProjectPeriodResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
  @ApiProperty({ enum: enumCodes('projectPeriodStatus') }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [ScopeItemResponse] }) items!: ScopeItemResponse[];
  @ApiPropertyOptional() prolongationDueOn?: string;
  @ApiPropertyOptional({ enum: enumCodes('prolongationResult') })
  prolongationResult?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) refusalReasonId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) refusalComment?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) decidedById?:
    string | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) decidedAt?: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true }) previousPeriodId?:
    string | null;
  @ApiPropertyOptional() currency?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) fxRate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) fxRateDate?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) contractVersionId?:
    string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Согласованная сумма версии договора периода, в её валюте',
  })
  amount?: string | null;
}
export class ProjectClientResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class ProjectComplexityResponse {
  @ApiProperty({ type: String, nullable: true }) levelId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null — «Не определена»',
  })
  name!: string | null;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty({ type: Date, nullable: true }) assessedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) assessedById!: string | null;
}
export class ProjectTeamMemberResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() roleName!: string;
}
export class ProjectTeamResponse {
  @ApiProperty({ description: 'Действующих участников на сегодня' })
  count!: number;
  @ApiProperty({
    type: [ProjectTeamMemberResponse],
    description: 'Первые пять; весь состав — /projects/:id/assignments',
  })
  members!: ProjectTeamMemberResponse[];
}
export class ProjectRulesResponse {
  @ApiProperty() requiresStrategySession!: boolean;
  @ApiProperty({ enum: enumCodes('teamAssignmentMode') })
  teamAssignmentMode!: string;
  @ApiProperty({
    description:
      'Оплата по схемам AdWave: доли участия, ставка и передача проекта',
  })
  adwavePay!: boolean;
}
export class ProjectStrategySessionResponse {
  @ApiProperty({
    enum: ['REQUIRED', 'SCHEDULED', 'HELD'],
    description: 'Требуется назначение, назначена, проведена',
  })
  status!: string;
  @ApiProperty({ description: 'Организатор — ответственный проекта' })
  ownerUserId!: string;
  @ApiProperty({ type: String, nullable: true }) eventId!: string | null;
  @ApiProperty({ type: Date, nullable: true }) heldAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) heldById!: string | null;
}
export class ProjectResponse {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() name?: string;
  @ApiPropertyOptional({ type: ProjectClientResponse })
  client?: ProjectClientResponse;
  @ApiPropertyOptional() directionId?: string;
  @ApiPropertyOptional({ enum: enumCodes('projectStatus') }) status?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) startDate?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) endDate?:
    string | null;
  @ApiPropertyOptional() version?: number;
  @ApiPropertyOptional({ type: ProjectPeriodResponse, nullable: true })
  latestPeriod?: ProjectPeriodResponse | null;
  @ApiPropertyOptional() dealId?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) contractId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) description?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) code?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) responsibleUserId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) responsibleName?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) complexityLevelId?:
    string | null;
  @ApiPropertyOptional({ type: ProjectComplexityResponse })
  complexity?: ProjectComplexityResponse;
  @ApiPropertyOptional({ type: ProjectRulesResponse })
  rules?: ProjectRulesResponse;
  @ApiPropertyOptional({
    type: ProjectTeamResponse,
    description: 'Только с team.read в области проекта',
  })
  team?: ProjectTeamResponse;
  @ApiPropertyOptional({ type: Date, nullable: true })
  teamConfirmedAt?: Date | null;
  @ApiPropertyOptional({
    type: ProjectStrategySessionResponse,
    nullable: true,
    description:
      'Пункт «Стратсессия»: null, если не требуется или ответственного ещё нет',
  })
  strategySession?: ProjectStrategySessionResponse | null;
  @ApiPropertyOptional({ type: Date, nullable: true })
  handedOverAt?: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) launchedAt?: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) closedAt?: Date | null;
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
}
export class ProlongationResponse {
  @ApiProperty({ type: ProjectPeriodResponse }) period!: ProjectPeriodResponse;
  @ApiProperty({ type: ProjectPeriodResponse, nullable: true })
  nextPeriod!: ProjectPeriodResponse | null;
}
export class ProjectFieldChangeResponse {
  @ApiProperty() field!: string;
  @ApiProperty({ type: String, nullable: true }) from!: string | null;
  @ApiProperty({ type: String, nullable: true }) to!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) fromLabel?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) toLabel?:
    string | null;
}
export class ProjectChangeResponse {
  @ApiProperty({ description: 'Курсор, целое строкой' }) id!: string;
  @ApiProperty({ enum: ['CREATE', 'UPDATE', 'DELETE'] }) action!: string;
  @ApiProperty() occurredAt!: Date;
  @ApiProperty({ enum: ['Project', 'ProjectPeriod', 'ProjectAssignment'] })
  entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty({ type: String, nullable: true }) actorUserId!: string | null;
  @ApiProperty({ type: String, nullable: true }) actorName!: string | null;
  @ApiProperty({ type: [ProjectFieldChangeResponse] })
  changes!: ProjectFieldChangeResponse[];
}
export class ResponsibleCandidateResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
}
export class LaunchQueueProblemResponse {
  @ApiProperty({
    description:
      'PROJECT_LAUNCH_START_MISSING, PROJECT_PERIOD_REQUIRED, PROJECT_LAUNCH_SCOPE_EMPTY, PROJECT_LAUNCH_UNIT_MISSING',
  })
  code!: string;
  @ApiPropertyOptional({ description: 'Позиция договора' }) itemId?: string;
}
export class LaunchQueueItemResponse {
  @ApiProperty() dealId!: string;
  @ApiProperty() dealNumber!: number;
  @ApiProperty() dealTitle!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty() clientName!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty() contractId!: string;
  @ApiProperty() contractNumber!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date' })
  signedOn!: string | null;
  @ApiProperty({
    type: [LaunchQueueProblemResponse],
    description: 'Пусто — запуск пройдёт; иначе данные исправляют в договоре',
  })
  problems!: LaunchQueueProblemResponse[];
}
export class ProjectVolumeResponse {
  @ApiProperty() scopeItemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty() assignmentId!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ description: 'Назначение действует сегодня' })
  active!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Договорный план позиции',
  })
  contractPlan!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Персональный план',
  })
  allocated!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Доля персонального плана в договорном: 60 — это 60 %; null — плана нет',
  })
  sharePercent!: string | null;
  @ApiProperty({ description: 'Принято по назначению' }) accepted!: string;
  @ApiProperty({ description: 'В работе: план незакрытых задач' })
  reserved!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Остаток исполнения: персональный план минус принятое',
  })
  executionRemainder!: string | null;
  @ApiProperty({ description: 'Доступно для постановки с учётом обоих планов' })
  available!: string;
  @ApiProperty({ type: String, nullable: true }) completionPercent!:
    string | null;
}
