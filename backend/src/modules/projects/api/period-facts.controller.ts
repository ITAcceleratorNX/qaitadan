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
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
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
import { Omittable } from '../../../platform/http/omittable.decorator';
import { Text } from '../../../platform/http/text.decorator';
import { IsBusinessDate } from '../../../platform/time/is-business-date.decorator';
import {
  type PeriodFactsFields,
  PeriodFactsService,
} from '../application/period-facts.service';

const CHURN = ['OUR_FAULT', 'NOT_OUR_FAULT'] as const;

export class PeriodFactsDto implements PeriodFactsFields {
  @ApiPropertyOptional({
    description: 'version из ответа; 0 — данных ещё нет',
    default: 0,
  })
  @Omittable()
  @IsInt()
  @Min(0)
  version?: number;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: '«Таргет» или «Таргет + ТикТок»',
  })
  @IsOptional()
  @IsUUID()
  serviceId?: string | null;
  @ApiPropertyOptional() @Omittable() @IsBoolean() isTemporary?: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Сумма проекта, ₸',
  })
  @IsOptional()
  @IsString()
  projectAmount?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Фиксированная часть договора, ₸',
  })
  @IsOptional()
  @IsString()
  contractFixedAmount?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Сумма KPI, ₸',
  })
  @IsOptional()
  @IsString()
  kpiAmount?: string | null;
  @ApiPropertyOptional() @Omittable() @IsBoolean() isRefund?: boolean;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date' })
  @IsOptional()
  @IsBusinessDate()
  terminatedOn?: string | null;
  @ApiPropertyOptional({ enum: [...CHURN], nullable: true })
  @IsOptional()
  @IsIn(CHURN)
  churnReason?: (typeof CHURN)[number] | null;
  @ApiPropertyOptional({ type: String, nullable: true, format: 'date' })
  @IsOptional()
  @IsBusinessDate()
  suspendedOn?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Цена на время приостановки, ₸',
  })
  @IsOptional()
  @IsString()
  suspensionPrice?: string | null;
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Номер периода клиента, подтверждённый вручную (история до CRM, параллельные проекты); null — по цепочке клиента',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(32767)
  clientPeriodNo?: number | null;
  @ApiProperty({ description: 'Основание изменения' })
  @Text(1000)
  reason!: string;
}

export class PeriodFactsResponse {
  @ApiProperty() periodId!: string;
  @ApiProperty({
    description:
      'Текущий пользователь может менять данные периода (право project.period.write в его области)',
  })
  editable!: boolean;
  @ApiProperty({ description: '0 — данных ещё нет' }) version!: number;
  @ApiProperty({ type: String, nullable: true }) serviceId!: string | null;
  @ApiProperty() isTemporary!: boolean;
  @ApiProperty({ type: String, nullable: true }) projectAmount!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractFixedAmount!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) kpiAmount!: string | null;
  @ApiProperty() isRefund!: boolean;
  @ApiProperty({ type: String, format: 'date', nullable: true }) terminatedOn!:
    string | null;
  @ApiProperty({ enum: [...CHURN], nullable: true }) churnReason!:
    string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true }) suspendedOn!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) suspensionPrice!:
    string | null;
  @ApiProperty({ type: Number, nullable: true }) clientPeriodNo!: number | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  updatedAt!: string | null;
}

@ApiTags('projects')
@ApiBearerAuth()
@ApiErrors()
@Controller('project-periods/:id/adwave-facts')
export class PeriodFactsController {
  constructor(private readonly facts: PeriodFactsService) {}

  @Get()
  @RequirePermission(P.PROJECT_FINANCE_READ)
  @ApiOperation({
    summary: 'Данные периода AdWave: услуга, суммы договора, завершение',
  })
  @ApiDataResponse(PeriodFactsResponse)
  get(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.facts.get(access, id);
  }

  @Put()
  @RequirePermission(P.PROJECT_PERIOD_WRITE)
  @ApiOperation({
    summary: 'Сохранить данные периода AdWave',
    description:
      'Исходный срок периода не меняется. Дата расторжения — внутри периода, иначе PERIOD_TERMINATION_OUTSIDE.',
  })
  @ApiDataResponse(PeriodFactsResponse)
  save(
    @CurrentAccess() access: AccessContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PeriodFactsDto,
  ) {
    return this.facts.save(access, id, body);
  }
}
