import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsUUID, Matches, Max, Min } from 'class-validator';
import type {
  AuditCursor,
  AuditFilter,
} from '../../../platform/audit/audit-reader';
import { Omittable } from '../../../platform/http/omittable.decorator';
import { Text } from '../../../platform/http/text.decorator';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_ENTITY_TYPE_LENGTH = 50;
const MAX_ENTITY_ID_LENGTH = 100;
/** Любое такое число помещается в bigint. */
const EVENT_ID = /^\d{1,18}$/;

class AuditCursorDto implements AuditCursor {
  @ApiPropertyOptional({
    description: 'meta.nextAfter из прошлого ответа: события старше него',
  })
  @Omittable()
  @Matches(EVENT_ID)
  after?: string;

  @ApiPropertyOptional({
    default: DEFAULT_LIMIT,
    minimum: 1,
    maximum: MAX_LIMIT,
  })
  @Omittable()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit: number = DEFAULT_LIMIT;
}

export class AccessLogQueryDto extends AuditCursorDto {
  @ApiPropertyOptional({ description: 'Только события этого пользователя' })
  @Omittable()
  @IsUUID()
  userId?: string;
}

export class AuditHistoryQueryDto
  extends AuditCursorDto
  implements AuditFilter
{
  @ApiProperty({ example: 'Employee' })
  @Text(MAX_ENTITY_TYPE_LENGTH)
  entityType!: string;

  @ApiProperty()
  @Text(MAX_ENTITY_ID_LENGTH)
  entityId!: string;
}
