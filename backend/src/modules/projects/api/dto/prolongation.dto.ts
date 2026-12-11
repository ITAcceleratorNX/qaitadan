import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUrl,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { NullableText } from '../../../../platform/http/text.decorator';
import { IsInstant } from '../../../../platform/time/is-instant.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type {
  CallFields,
  ProlongationFilter,
  ProlongationFilterState,
  ReportFields,
} from '../../application/prolongations.service';

const STATES = ['UPCOMING', 'OVERDUE', 'BLOCKED', 'DECIDED'] as const;
const RESULTS = ['PENDING', 'EXTENDED', 'NOT_EXTENDED', 'NOT_APPLICABLE'];
const BLOCKERS = [
  'NO_RESPONSIBLE',
  'SEVERAL_RESPONSIBLE',
  'RESPONSIBLE_WITHOUT_ACCOUNT',
];
const PREPARATION = ['NOT_STARTED', 'REPORT_READY', 'CALL_HELD'];

/** Версия подготовки: 0 — записи ещё нет, первое сохранение её создаёт. */
class NotesVersionDto {
  @ApiProperty({
    example: 0,
    description:
      'notes.version из последнего ответа, 0 — подготовки ещё нет. Если её уже изменили — 409',
  })
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  version!: number;
}

export class ProlongationQueryDto
  extends PageQueryDto
  implements ProlongationFilter
{
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ description: 'Ответственный (карточка сотрудника)' })
  @Omittable()
  @IsUUID()
  responsibleEmployeeId?: string;
  @ApiPropertyOptional({ enum: STATES })
  @Omittable()
  @IsIn(STATES)
  state?: ProlongationFilterState;
  @ApiPropertyOptional({ description: 'Дата пролонгации — с' })
  @Omittable()
  @IsBusinessDate()
  from?: string;
  @ApiPropertyOptional({ description: 'Дата пролонгации — по' })
  @Omittable()
  @IsBusinessDate()
  to?: string;
}

export class ProlongationReportDto
  extends NotesVersionDto
  implements ReportFields
{
  @ApiProperty({ description: 'Предварительный итоговый отчёт готов' })
  @IsBoolean()
  reportReady!: boolean;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  reportComment?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Ссылка на отчёт; содержание отчёта CRM не генерирует',
  })
  @NullableText(500)
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  reportUrl?: string | null;
}

export class ProlongationCallDto extends NotesVersionDto implements CallFields {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Дата и время созвона. Назначение создаёт событие в календаре, перенос его обновляет',
  })
  @IsOptional()
  @IsInstant()
  callAt?: string | null;
  @ApiProperty({ description: 'Созвон проведён: нужны дата и итоги' })
  @IsBoolean()
  callHeld!: boolean;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(4000)
  callSummary?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(4000)
  callFeedback?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'План на следующий месяц',
  })
  @NullableText(4000)
  nextPlan?: string | null;
}

export class ProlongationCardResponsibleResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() fullName!: string;
}

export class ProlongationCardTaskResponse {
  @ApiProperty() id!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  dueAt!: Date | null;
}

export class ProlongationCardNotesResponse {
  @ApiProperty() reportReady!: boolean;
  @ApiProperty({ type: String, nullable: true }) reportComment!: string | null;
  @ApiProperty({ type: String, nullable: true }) reportUrl!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  callAt!: Date | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Событие созвона в календаре',
  })
  callEventId!: string | null;
  @ApiProperty() callHeld!: boolean;
  @ApiProperty({ type: String, nullable: true }) callSummary!: string | null;
  @ApiProperty({ type: String, nullable: true }) callFeedback!: string | null;
  @ApiProperty({ type: String, nullable: true }) nextPlan!: string | null;
  @ApiProperty({ description: 'version для следующей правки подготовки' })
  version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}

export class ProlongationCardResponse {
  @ApiProperty() periodId!: string;
  @ApiProperty({ description: 'version периода — для записи итога' })
  periodVersion!: number;
  @ApiProperty() seqNo!: number;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() projectStatus!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() directionName!: string;
  @ApiProperty({ format: 'date' }) startsOn!: string;
  @ApiProperty({ format: 'date' }) endsOn!: string;
  @ApiProperty({ format: 'date', description: 'Дата пролонгации' })
  dueOn!: string;
  @ApiProperty({
    format: 'date',
    description: 'С этой даты в задачнике стоит «Подготовить отчёт и созвон»',
  })
  taskFrom!: string;
  @ApiProperty({ enum: RESULTS }) result!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  decidedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true })
  refusalReasonName!: string | null;
  @ApiProperty({ type: String, nullable: true })
  refusalComment!: string | null;
  @ApiProperty({ type: ProlongationCardResponsibleResponse, nullable: true })
  responsible!: ProlongationCardResponsibleResponse | null;
  @ApiProperty({
    enum: BLOCKERS,
    nullable: true,
    description: 'Почему автозадачу нельзя поставить',
  })
  blocker!: string | null;
  @ApiProperty({ enum: PREPARATION }) preparation!: string;
  @ApiProperty({ description: 'Дата прошла, итога нет' }) overdue!: boolean;
  @ApiProperty({ type: ProlongationCardNotesResponse, nullable: true })
  notes!: ProlongationCardNotesResponse | null;
  @ApiProperty({ type: ProlongationCardTaskResponse, nullable: true })
  task!: ProlongationCardTaskResponse | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Редакция договора периода',
  })
  contractVersionId!: string | null;
}

export class ProlongationCardHistoryResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) occurredAt!: Date;
  @ApiProperty() action!: string;
  @ApiProperty({ enum: ['PERIOD', 'PREPARATION'] }) subject!: string;
  @ApiProperty({ type: String, nullable: true }) actorName!: string | null;
  @ApiProperty({ type: [String], description: 'Изменённые поля' })
  fields!: string[];
}

export class ProlongationCardDetailResponse extends ProlongationCardResponse {
  @ApiProperty({ type: [ProlongationCardHistoryResponse] })
  history!: ProlongationCardHistoryResponse[];
}
