import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { PageQueryDto } from '../../../../platform/http/page';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { QueryBoolean } from '../../../../platform/http/query-boolean.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { IsInstant } from '../../../../platform/time/is-instant.decorator';
import { enumCodes } from '../../../directory';
import type { AccrualBasisFilter } from '../../application/accrual-bases';
import type { WorkloadFilter } from '../../application/workload.query';

const NORM_STATUSES = [
  'OK',
  'OVER_NORM',
  'UNDER_NORM',
  'NOT_SET',
  'NOT_APPLICABLE',
];

export class WorkloadQueryDto extends PageQueryDto implements WorkloadFilter {
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional({
    description: 'Бизнес-дата YYYY-MM-DD; по умолчанию сегодня',
  })
  @Omittable()
  @IsBusinessDate()
  date?: string;
  @ApiPropertyOptional({
    type: Boolean,
    description: 'Только сотрудники, чья оплата в проектах требует уточнения',
  })
  @Omittable()
  @QueryBoolean()
  needsClarification?: boolean;
}
export class WorkloadDateDto {
  @ApiPropertyOptional({
    description: 'Бизнес-дата YYYY-MM-DD; по умолчанию сегодня',
  })
  @Omittable()
  @IsBusinessDate()
  date?: string;
}
export class AccrualBasisQueryDto
  extends PageQueryDto
  implements AccrualBasisFilter
{
  @ApiPropertyOptional({ description: 'Принято с этого момента' })
  @Omittable()
  @IsInstant()
  from?: string;
  @ApiPropertyOptional({ description: 'Принято до этого момента' })
  @Omittable()
  @IsInstant()
  to?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() employeeId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
}

export class NormBoundsResponse {
  @ApiProperty({ type: String, nullable: true }) value!: string | null;
  @ApiProperty({ type: String, nullable: true }) minValue!: string | null;
  @ApiProperty({ type: String, nullable: true }) maxValue!: string | null;
}
export class WorkloadNormResponse {
  @ApiProperty({ enum: ['MAX_ACTIVE_PROJECTS', 'UNITS_PER_MONTH'] })
  metric!: string;
  @ApiProperty({ type: String, nullable: true })
  specializationId!: string | null;
  @ApiProperty() directionId!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiPropertyOptional({ description: 'Проектов одновременно' })
  actual?: string;
  @ApiPropertyOptional({ description: 'Персональный план в единице' })
  planned?: string;
  @ApiPropertyOptional() accepted?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  completionPercent?: string | null;
  @ApiProperty({ type: NormBoundsResponse, nullable: true })
  norm!: NormBoundsResponse | null;
  @ApiProperty({ enum: NORM_STATUSES }) status!: string;
}
export class WorkloadSummaryResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() activeProjects!: number;
  @ApiProperty({ type: [WorkloadNormResponse] }) norms!: WorkloadNormResponse[];
  @ApiProperty({ enum: NORM_STATUSES }) status!: string;
  @ApiProperty({
    enum: enumCodes('payrollReadiness'),
    nullable: true,
    description:
      'Готовность оплаты к расчёту; null — нет участия в проектах Production',
  })
  payrollReadiness!: string | null;
}
export class WorkloadItemResponse {
  @ApiProperty() assignmentId!: string;
  @ApiProperty() scopeItemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractPlan!: string | null;
  @ApiProperty({ type: String, nullable: true }) allocated!: string | null;
  @ApiProperty() accepted!: string;
  @ApiProperty() reserved!: string;
  @ApiProperty({ type: String, nullable: true })
  executionRemainder!: string | null;
  @ApiProperty({ type: String, nullable: true })
  completionPercent!: string | null;
}
export class WorkloadPeriodResponse {
  @ApiProperty() id!: string;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
}
export class WorkloadProjectResponse {
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty({ type: [String] }) roles!: string[];
  @ApiProperty({ type: WorkloadPeriodResponse, nullable: true })
  period!: WorkloadPeriodResponse | null;
  @ApiProperty({ type: [WorkloadItemResponse] }) items!: WorkloadItemResponse[];
  @ApiProperty({
    description: 'Проект можно открыть: иначе он показывается без ссылки',
  })
  linked!: boolean;
  @ApiProperty({
    enum: enumCodes('payrollReadiness'),
    nullable: true,
    description:
      'Готовность оплаты к расчёту; null — нет участия в проектах Production',
  })
  payrollReadiness!: string | null;
}
export class EmployeeWorkloadResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() date!: string;
  @ApiProperty() activeProjects!: number;
  @ApiProperty({ type: [WorkloadProjectResponse] })
  projects!: WorkloadProjectResponse[];
  @ApiProperty({
    type: [WorkloadNormResponse],
    description:
      'По каждой единице отдельно: план, принято, процент и норматив',
  })
  units!: WorkloadNormResponse[];
  @ApiProperty({ type: [WorkloadNormResponse] }) norms!: WorkloadNormResponse[];
  @ApiProperty({ enum: NORM_STATUSES }) status!: string;
}
export class AcceptanceBasisResponse {
  @ApiProperty() acceptanceId!: string;
  @ApiProperty() taskId!: string;
  @ApiProperty() taskTitle!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectName!: string | null;
  @ApiProperty({ type: String, nullable: true })
  projectPeriodId!: string | null;
  @ApiProperty({ type: String, nullable: true }) scopeItemId!: string | null;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty() quantity!: string;
  @ApiProperty({ type: [Number], description: 'Длительности в секундах' })
  durations!: number[];
  @ApiProperty() acceptedAt!: Date;
  @ApiProperty() acceptedById!: string;
  @ApiProperty() submissionId!: string;
  @ApiProperty({ type: String, nullable: true }) paymentTermId!: string | null;
  @ApiProperty({
    enum: ['AGREED', 'NOT_AGREED'],
    description: 'NOT_AGREED — «Не согласована», ставки нет, а не ноль',
  })
  rateStatus!: string;
}
