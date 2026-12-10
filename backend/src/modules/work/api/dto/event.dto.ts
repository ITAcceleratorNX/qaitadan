import { IsInstant } from '../../../../platform/time/is-instant.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { enumCodes } from '../../../directory';
import { PageQueryDto } from '../../../../platform/http/page';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text, NullableText } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import type {
  NewEvent,
  ScheduleEvent,
  EventFilter,
} from '../../application/event.types';
import type { EventStatus, ParticipantFields } from '../../domain/event-policy';
export class EventParticipantDto implements ParticipantFields {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  userId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  employeeId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  contactId?: string | null;
}
/**
 * Время — точное (`startsAt`, `endsAt`) или дни целиком (`allDay`, `startsOn`, `endsOn`),
 * но не оба способа сразу (ADR-27 D9).
 */
export class ScheduleEventFields implements ScheduleEvent {
  @ApiProperty() @Text(300) title!: string;
  @ApiPropertyOptional({ description: 'Начало; не вместе с startsOn' })
  @Omittable()
  @IsInstant()
  startsAt?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsInstant()
  endsAt?: string | null;
  @ApiPropertyOptional({ description: 'Событие на целый день' })
  @Omittable()
  @IsBoolean()
  allDay?: boolean;
  @ApiPropertyOptional({ format: 'date', description: 'Первый день' })
  @Omittable()
  @IsBusinessDate()
  startsOn?: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'date',
    description: 'Последний день включительно; по умолчанию — первый',
  })
  @IsOptional()
  @IsBusinessDate()
  endsOn?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(500)
  locationOrUrl?: string | null;
}
export class NewEventDto extends ScheduleEventFields implements NewEvent {
  @ApiProperty() @IsUUID() projectId!: string;
  @ApiPropertyOptional({ type: [EventParticipantDto] })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => EventParticipantDto)
  participants?: EventParticipantDto[];
}
import { IntersectionType, PartialType } from '@nestjs/swagger';
export class ScheduleEventDto extends IntersectionType(
  PartialType(ScheduleEventFields, { skipNullProperties: false }),
  VersionDto,
) {}
export class AddEventParticipantDto extends IntersectionType(
  EventParticipantDto,
  VersionDto,
) {}
export class EventQueryDto extends PageQueryDto implements EventFilter {
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional()
  @Omittable()
  @IsInstant()
  from?: string;
  @ApiPropertyOptional()
  @Omittable()
  @IsInstant()
  to?: string;
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional({ enum: enumCodes('eventStatus') })
  @Omittable()
  @IsIn(enumCodes('eventStatus'))
  status?: EventStatus;
  @ApiPropertyOptional({
    enum: ['me'],
    description: 'me — события, где участвует текущий пользователь',
  })
  @Omittable()
  @IsIn(['me'])
  participant?: 'me';
}
