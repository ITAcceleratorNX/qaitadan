import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type {
  FormRequest,
  TransitionRequest,
} from '../../application/adwave-statement.service';
import type { StatementRowsFilter } from '../../application/adwave-statement-query';

export class StatementFormDto implements FormRequest {
  @ApiProperty({ format: 'date', description: 'Любой день месяца' })
  @IsBusinessDate()
  month!: string;
  @ApiPropertyOptional({
    description: 'Запуск 2.2; по умолчанию — действующий запуск месяца',
  })
  @IsOptional()
  @IsUUID()
  runId?: string;
  @ApiPropertyOptional({
    description: 'Направление AdWave; по умолчанию — единственное',
  })
  @IsOptional()
  @IsUUID()
  directionId?: string;
}

export class StatementRevisionDto implements TransitionRequest {
  @ApiProperty({ description: 'Номер версии, которую видел пользователь' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  revision!: number;
}

export class StatementReturnDto extends StatementRevisionDto {
  @ApiProperty({ description: 'Что исправить: обязательный комментарий' })
  @Text(1000)
  reason!: string;
}

export class StatementDecisionDto extends StatementRevisionDto {
  @ApiProperty({
    description: 'Ключ повтора: тот же ключ возвращает прежнее решение',
  })
  @IsString()
  @Text(100)
  idempotencyKey!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(1000)
  reason?: string | null;
}

export class StatementVersionQueryDto {
  @ApiPropertyOptional({
    description: 'Номер версии; по умолчанию — действующая',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  revision?: number;
}

export class StatementRowsQueryDto
  extends PageQueryDto
  implements StatementRowsFilter
{
  @ApiPropertyOptional({
    description: 'Номер версии; по умолчанию — действующая',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10_000)
  revision?: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() employeeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectRoleId?: string;
  @ApiPropertyOptional({
    description: 'Код причины: RATE_MISSING, QUALITY_DECISION_MISSING…',
  })
  @IsOptional()
  @Text(60)
  issueCode?: string;
}
