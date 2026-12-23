import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  type AccessContext,
  CurrentAccess,
  P,
  RequirePermission,
} from '../../../access/policy';
import {
  ApiDataResponse,
  ApiErrors,
} from '../../../platform/http/api-data-response.decorator';
import { NullableText } from '../../../platform/http/text.decorator';
import {
  type QualityFields,
  QualityEvaluationsService,
} from '../application/quality-evaluations.service';

const score = () => {
  const decorators = [
    ApiProperty({
      type: Number,
      nullable: true,
      minimum: 0,
      maximum: 3,
      description: 'Целое 0–3; null — не заполнено (0 — заполненный балл)',
    }),
    IsOptional(),
    IsInt(),
    Min(0),
    Max(3),
  ];
  return (target: object, key: string) => {
    for (const d of decorators) d(target, key);
  };
};

export class QualityScoresDto {
  @score() initiative!: number | null;
  @score() launches!: number | null;
  @score() creatives!: number | null;
  @score() communication!: number | null;
  @score() metrics!: number | null;
}

export class QualityEvaluationDto implements QualityFields {
  @ApiProperty() @IsUUID() employeeId!: string;
  @ApiProperty() @IsUUID() projectRoleId!: string;
  @ApiProperty({ type: QualityScoresDto })
  @ValidateNested()
  @Type(() => QualityScoresDto)
  scores!: QualityScoresDto;
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: '«Начислять бонус»: null — решения нет, false — явный запрет',
  })
  @IsOptional()
  @IsBoolean()
  bonusDecision!: boolean | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(1000)
  comment?: string | null;
  @ApiProperty({ description: 'version из ответа; 0 — оценки ещё нет' })
  @IsInt()
  @Min(0)
  version!: number;
}

class QualityIntervalResponse {
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Последний день участия включительно; null — до конца',
  })
  to!: string | null;
}

class QualityEvaluationResponse {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: QualityScoresDto }) scores!: QualityScoresDto;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Сумма баллов 0–15; null — оценка неполная',
  })
  total!: number | null;
  @ApiProperty({ type: Boolean, nullable: true }) bonusDecision!:
    boolean | null;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}

export class QualityMemberResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty({ type: [String] }) assignmentIds!: string[];
  @ApiProperty({ type: [QualityIntervalResponse] })
  intervals!: QualityIntervalResponse[];
  @ApiProperty({ type: QualityEvaluationResponse, nullable: true })
  evaluation!: QualityEvaluationResponse | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Доля максимума бонуса по шкале ставки, %; null — оценка неполная или шкалы нет',
  })
  sharePercent!: string | null;
}

export class QualitySavedResponse {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({
    type: [String],
    description:
      'Месяцы периода (первые числа): открытые обновятся сами, состояние — GET /adwave-payroll/refresh',
  })
  affectedMonths!: string[];
}

@ApiTags('projects')
@ApiBearerAuth()
@ApiErrors()
@Controller('project-periods/:id/adwave-quality')
export class QualityEvaluationsController {
  constructor(private readonly quality: QualityEvaluationsService) {}

  @Get()
  @RequirePermission(P.PROJECT_QUALITY_READ)
  @ApiOperation({
    summary: 'Оценки качества участников периода AdWave',
    description:
      'Одна строка на сотрудника и роль: интервалы участия, баллы и решение о бонусе. Сумм нет.',
  })
  @ApiDataResponse(QualityMemberResponse, 'list')
  list(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quality.list(access, id);
  }

  @Put()
  @RequirePermission(P.PROJECT_QUALITY_WRITE)
  @ApiOperation({
    summary: 'Сохранить оценку качества участника за период',
    description:
      'Ключ — период, сотрудник и роль. Повторное сохранение той же версии — CONCURRENT_MODIFICATION. Открытые месяцы расчёта, которых касается правка, обновляются автоматически.',
  })
  @ApiDataResponse(QualitySavedResponse)
  save(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: QualityEvaluationDto,
  ) {
    return this.quality.save(access, id, body);
  }
}
