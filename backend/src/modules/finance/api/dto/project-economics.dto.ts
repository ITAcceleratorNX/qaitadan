import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type { AccrualSummaryFilter } from '../../application/finance-query';
import type { ProjectEconomicsFilter } from '../../application/project-economics.service';

export class ProjectEconomicsQueryDto
  extends PageQueryDto
  implements ProjectEconomicsFilter
{
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
}
export class AccrualSummaryQueryDto
  extends PageQueryDto
  implements AccrualSummaryFilter
{
  @ApiPropertyOptional({ example: '2027-01-01' })
  @Omittable()
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  monthFrom?: string;
  @ApiPropertyOptional({ example: '2027-12-01' })
  @Omittable()
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  monthTo?: string;
}

class PlanProfileResponse {
  @ApiProperty() taxRate!: string;
  @ApiProperty() plannedProjectsCount!: string;
  @ApiProperty() avgAgencyCheck!: string;
  @ApiProperty() adminExpensesTotal!: string;
}
class PlanResponse {
  @ApiProperty() calculationId!: string;
  @ApiProperty() checkAmount!: string;
  @ApiProperty() fotTotal!: string;
  @ApiProperty() taxAmount!: string;
  @ApiProperty() adminShare!: string;
  @ApiProperty() margin!: string;
  @ApiProperty({ type: String, nullable: true }) marginPct!: string | null;
  @ApiProperty({
    type: PlanProfileResponse,
    description:
      'Версия профиля плана: по ней же считаются налог и адм. доля факта',
  })
  profile!: PlanProfileResponse;
}
class ActualResponse {
  @ApiProperty({ enum: ['CALCULATED', 'NOT_CALCULATED'] }) status!: string;
  @ApiPropertyOptional({
    enum: [
      'CHECK_MISSING',
      'PARAMETERS_MISSING',
      'SALARY_BASE_MISSING',
      'LINES_NEED_REVIEW',
    ],
    isArray: true,
    description: 'Почему не посчитано (только NOT_CALCULATED)',
  })
  reasons?: string[];
  @ApiPropertyOptional({ description: 'ФОТ по подтверждённым строкам' })
  fotApproved?: string;
  @ApiPropertyOptional({ description: 'ФОТ по предварительным строкам' })
  fotPreliminary?: string;
  @ApiPropertyOptional({ description: 'Распределённый оклад' })
  salaryShare?: string;
  @ApiPropertyOptional() fotTotal?: string;
  @ApiPropertyOptional() taxAmount?: string;
  @ApiPropertyOptional() adminShare?: string;
  @ApiPropertyOptional({ description: 'Модельная маржа, не прибыль' })
  margin?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  marginPct?: string | null;
}
class DeviationResponse {
  @ApiProperty() fotTotal!: string;
  @ApiProperty() margin!: string;
}
export class ProjectEconomicsResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() seqNo!: number;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
  @ApiProperty({ type: PlanResponse, nullable: true })
  plan!: PlanResponse | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Договорный чек, KZT',
  })
  checkKzt!: string | null;
  @ApiProperty({ type: ActualResponse }) actual!: ActualResponse;
  @ApiProperty({ type: DeviationResponse, nullable: true })
  deviation!: DeviationResponse | null;
}
class FotGroupResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() count!: number;
  @ApiProperty() amountKzt!: string;
}
class SalaryShareResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() month!: string;
  @ApiProperty() salaryKzt!: string;
  @ApiProperty({ type: Number, nullable: true }) plannedProjects!:
    number | null;
}
export class ProjectEconomicsDetailResponse extends ProjectEconomicsResponse {
  @ApiPropertyOptional({ type: [FotGroupResponse] }) fot?: FotGroupResponse[];
  @ApiPropertyOptional({ type: [SalaryShareResponse] })
  salaryShares?: SalaryShareResponse[];
}
export class AccrualSummaryResponse {
  @ApiProperty() accrualMonth!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() count!: number;
  @ApiProperty() amountKzt!: string;
}
