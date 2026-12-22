import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import {
  ADWAVE_GRADES,
  ADWAVE_ROLES,
  ADWAVE_STATES,
  PROJECT_COMPONENTS,
  type AdwaveGrade,
  type AdwaveRole,
} from '../../domain/adwave-scheme';
import { ComponentDto, SchemeResponse } from './adwave-scheme.dto';

const GRADES = [...ADWAVE_GRADES];

export class TermProposalQueryDto {
  @ApiProperty({ enum: [...ADWAVE_ROLES] })
  @IsIn(ADWAVE_ROLES)
  roleCode!: AdwaveRole;
  @ApiPropertyOptional({ enum: GRADES })
  @IsOptional()
  @IsIn(ADWAVE_GRADES)
  grade?: AdwaveGrade;
  @ApiProperty({ type: String, format: 'date' })
  @IsBusinessDate()
  date!: string;
}

export class TermDto {
  @ApiProperty({ enum: [...ADWAVE_ROLES] })
  @IsIn(ADWAVE_ROLES)
  roleCode!: AdwaveRole;
  @ApiPropertyOptional({ enum: GRADES, nullable: true })
  @IsOptional()
  @IsIn(ADWAVE_GRADES)
  grade?: AdwaveGrade | null;
  @ApiProperty({
    type: String,
    format: 'date',
    description: 'Дата вступления в силу',
  })
  @IsBusinessDate()
  validFrom!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Версия шаблона, из которой взяты значения',
  })
  @IsOptional()
  @IsUUID()
  schemeId?: string | null;
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    description:
      'Только для тимлида: плановое число проектов — база доли оклада в экономике проекта',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  plannedProjects?: number | null;
  @ApiProperty({ description: 'Причина: согласование или изменение условий' })
  @Text(500)
  reason!: string;
  @ApiProperty({ type: [ComponentDto] })
  @IsArray()
  // Проектные компоненты или процент копирайтера
  @ArrayMaxSize(PROJECT_COMPONENTS.length)
  @ValidateNested({ each: true })
  @Type(() => ComponentDto)
  values!: ComponentDto[];
}

export class TermValueResponse {
  @ApiProperty() code!: string;
  @ApiProperty({ enum: [...ADWAVE_STATES] }) state!: string;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ type: String, nullable: true }) percent!: string | null;
  @ApiProperty({ type: String, nullable: true }) serviceId!: string | null;
  @ApiProperty({ description: 'Изменено вручную относительно шаблона' })
  overridden!: boolean;
}

export class TermResponse {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty() employeeId!: string;
  @ApiProperty({ enum: [...ADWAVE_ROLES] }) roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty({ enum: GRADES, nullable: true }) grade!: string | null;
  @ApiProperty({ type: String, format: 'date' }) validFrom!: string;
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Первый день, когда версия уже не действует',
  })
  validTo!: string | null;
  @ApiProperty({ type: String, nullable: true }) schemeId!: string | null;
  @ApiProperty({ type: String, nullable: true }) schemeName!: string | null;
  @ApiProperty({ type: Number, nullable: true }) plannedProjects!:
    number | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Есть более новая версия шаблона: её можно применить отдельным действием',
  })
  newerSchemeId!: string | null;
  @ApiProperty({ type: String, nullable: true }) previousId!: string | null;
  @ApiProperty() reason!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: [TermValueResponse] }) values!: TermValueResponse[];
}

export class ProposalValueResponse {
  @ApiProperty() code!: string;
  @ApiProperty({ enum: [...ADWAVE_STATES] }) state!: string;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ type: String, nullable: true }) percent!: string | null;
  @ApiProperty({ type: String, nullable: true }) serviceId!: string | null;
}

export class TermProposalResponse {
  @ApiProperty({ enum: [...ADWAVE_ROLES] }) roleCode!: string;
  @ApiProperty({ enum: GRADES, nullable: true }) grade!: string | null;
  @ApiProperty({ type: String, format: 'date' }) date!: string;
  @ApiProperty({ enum: ['TEMPLATE', 'NONE'] }) source!: string;
  @ApiProperty({ type: SchemeResponse, nullable: true })
  scheme!: SchemeResponse | null;
  @ApiProperty({ type: [ProposalValueResponse] })
  values!: ProposalValueResponse[];
}

export class RateIssuesQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() employeeId?: string;
}

export class AdwaveRateResponse {
  @ApiProperty() assignmentId!: string;
  @ApiProperty({
    description:
      'Пустая строка, если дата участия вне периодов проекта (NO_PERIOD)',
  })
  periodId!: string;
  @ApiProperty({ type: String, format: 'date' }) periodStartsOn!: string;
  @ApiProperty({ type: String, format: 'date' }) periodEndsOn!: string;
  @ApiProperty({
    enum: ['FIXED', 'NEEDS_CLARIFICATION'],
    description: 'FIXED — «Условия закреплены»; начисление не подтверждает',
  })
  status!: string;
  @ApiProperty({
    enum: [
      'NO_PERIOD',
      'NO_EMPLOYEE_TERMS',
      'AMBIGUOUS_TERMS',
      'TRANSFER_SOURCE_UNRATED',
      'TERMS_NOT_BOUND',
    ],
    nullable: true,
  })
  reason!: string | null;
  @ApiProperty({ type: String, format: 'date' }) date!: string;
  @ApiProperty({ enum: ['EMPLOYEE_TERMS', 'TRANSFER'], nullable: true })
  source!: string | null;
  @ApiProperty({ enum: GRADES, nullable: true }) employeeGrade!: string | null;
  @ApiProperty({ enum: GRADES, nullable: true }) rateGrade!: string | null;
  @ApiProperty({ type: String, nullable: true }) employeeTermId!: string | null;
  @ApiProperty({ type: String, nullable: true })
  originAssignmentId!: string | null;
  @ApiProperty({ type: String, nullable: true })
  suggestedSchemeId!: string | null;
  @ApiProperty({ type: [String] }) missing!: string[];
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Применённые параметры: значения, шкалы, шаг бонуса',
  })
  parameters!: unknown;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  fixedAt!: string | null;
}

class CalcPeriodResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty({ type: String, nullable: true })
  contractVersionId!: string | null;
  @ApiProperty({ type: String, nullable: true })
  previousPeriodId!: string | null;
  @ApiProperty() seqNo!: number;
  @ApiProperty({ type: String, format: 'date' }) startsOn!: string;
  @ApiProperty({ type: String, format: 'date' }) endsOn!: string;
  @ApiProperty() status!: string;
  @ApiProperty() prolongationResult!: string;
}

export class PeriodFactsView {
  @ApiProperty({ type: String, nullable: true }) serviceId!: string | null;
  @ApiProperty() isTemporary!: boolean;
  @ApiProperty({ type: String, nullable: true }) projectAmount!: string | null;
  @ApiProperty({ type: String, nullable: true })
  contractFixedAmount!: string | null;
  @ApiProperty({ type: String, nullable: true }) kpiAmount!: string | null;
  @ApiProperty() isRefund!: boolean;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  terminatedOn!: string | null;
  @ApiProperty({ enum: ['OUR_FAULT', 'NOT_OUR_FAULT'], nullable: true })
  churnReason!: string | null;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  suspendedOn!: string | null;
  @ApiProperty({ type: String, nullable: true })
  suspensionPrice!: string | null;
}

class CalcAssignmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty({ type: String, format: 'date' }) validFrom!: string;
  @ApiProperty({
    type: String,
    format: 'date',
    nullable: true,
    description: 'Первый день, когда участие уже не действует',
  })
  validTo!: string | null;
  @ApiProperty() sharePercent!: string;
  @ApiProperty({ type: String, nullable: true })
  transferSourceId!: string | null;
  @ApiProperty({ type: AdwaveRateResponse }) rate!: AdwaveRateResponse;
}

class CalcGapResponse {
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty() reason!: string;
  @ApiProperty({ type: [String] }) fields!: string[];
}

export class CalculationInputResponse {
  @ApiProperty({ type: CalcPeriodResponse }) period!: CalcPeriodResponse;
  @ApiProperty({ type: PeriodFactsView, nullable: true })
  facts!: PeriodFactsView | null;
  @ApiProperty({ type: [CalcAssignmentResponse] })
  assignments!: CalcAssignmentResponse[];
  @ApiProperty({ type: [CalcGapResponse] }) gaps!: CalcGapResponse[];
}
