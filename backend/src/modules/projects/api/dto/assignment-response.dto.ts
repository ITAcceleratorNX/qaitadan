import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
import { CalculatedPercentResponse } from '../../../finance';
export class AssignmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) dealId!: string | null;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty({ enum: enumCodes('assignmentStage') }) stage!: string;
  @ApiProperty() validFrom!: string;
  @ApiProperty({ type: String, nullable: true }) validTo!: string | null;
  @ApiProperty({ enum: enumCodes('assignmentEndReason'), nullable: true })
  endReason!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Причина замены или снятия',
  })
  endComment!: string | null;
  @ApiProperty({ type: String, nullable: true }) replacedByAssignmentId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) sourceAssignmentId!:
    string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Назначение, из которого передано участие',
  })
  transferSourceId!: string | null;
  @ApiProperty({ description: 'Доля участия в роли, %' }) sharePercent!: string;
  @ApiProperty({ type: String, nullable: true }) assignedById!: string | null;
  @ApiProperty() version!: number;
}
export class TransferResultResponse {
  @ApiProperty({
    type: [AssignmentResponse],
    description: 'Затронутые назначения: закрытое, остаток прежнего и новое',
  })
  assignments!: AssignmentResponse[];
  @ApiProperty({
    description: 'Назначение, чья ставка применяется к переданной части',
  })
  rateOriginAssignmentId!: string;
}
export class PinnedPaymentTermResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: enumCodes('paymentScheme') }) scheme!: string;
  @ApiProperty({ type: String, nullable: true }) fixedAmount!: string | null;
  @ApiProperty({ type: String, nullable: true }) perProjectAmount!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) unitRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty() currency!: string;
  @ApiProperty({ format: 'date' }) validFrom!: string;
  @ApiProperty({ type: String, nullable: true, format: 'date' }) validTo!:
    string | null;
  @ApiProperty({ description: 'Ручная ставка этого назначения' })
  individual!: boolean;
  @ApiProperty({ enum: enumCodes('paymentTierBasis') }) tierBasis!: string;
  @ApiProperty({ enum: enumCodes('paymentRateBasis'), nullable: true })
  rateBasis!: string | null;
  @ApiProperty({ enum: enumCodes('payPercentSource'), nullable: true })
  payPercentSource!: string | null;
  @ApiProperty({ enum: enumCodes('overLimitRule'), nullable: true })
  overLimitRule!: string | null;
}
export class PaymentTermSegmentResponse {
  @ApiProperty({ format: 'date' }) validFrom!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'date',
    description: 'Первый день без этих условий; null — до конца участия',
  })
  validTo!: string | null;
  @ApiProperty({
    type: PinnedPaymentTermResponse,
    nullable: true,
    description: 'null — ставка в этом отрезке не согласована',
  })
  paymentTerm!: PinnedPaymentTermResponse | null;
}
export class AssignmentPayrollResponse {
  @ApiProperty() periodId!: string;
  @ApiProperty({ enum: enumCodes('payrollReadiness') }) readiness!: string;
  @ApiPropertyOptional({
    enum: enumCodes('accrualBlocker'),
    isArray: true,
    description: 'Чего не хватает; только при compensation.read',
  })
  gaps?: string[];
  @ApiPropertyOptional({
    type: CalculatedPercentResponse,
    nullable: true,
    description:
      'Процент для оплаты; только при compensation.read. null — ставки за проект нет',
  })
  payPercent?: CalculatedPercentResponse | null;
}
export class TeamAssignmentResponse extends AssignmentResponse {
  @ApiPropertyOptional({
    type: PinnedPaymentTermResponse,
    nullable: true,
    description:
      'Условия на сегодня. Только при compensation.read; null — ставка не согласована',
  })
  paymentTerm?: PinnedPaymentTermResponse | null;
  @ApiPropertyOptional({
    type: [PaymentTermSegmentResponse],
    description:
      'Всё участие по отрезкам условий; только при compensation.read',
  })
  paymentTermSegments?: PaymentTermSegmentResponse[];
  @ApiPropertyOptional({
    enum: ['AGREED', 'NOT_AGREED'],
    description: 'Только при compensation.read',
  })
  rateStatus?: string;
  @ApiProperty({
    type: AssignmentPayrollResponse,
    nullable: true,
    description:
      'Готовность к расчёту за период; null — участия в периоде нет или проект считает расчёт AdWave',
  })
  payroll!: AssignmentPayrollResponse | null;
}
export class ScopeAssignmentResponse {
  @ApiProperty() scopeItemId!: string;
  @ApiProperty() assignmentId!: string;
  @ApiProperty({ type: String, nullable: true }) plannedVolume!: string | null;
}
export class CandidateProjectResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class TeamCandidateResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ enum: enumCodes('employeeCategory') }) category!: string;
  @ApiProperty({ type: String, nullable: true }) position!: string | null;
  @ApiProperty({ description: 'Действующих участий во всех проектах' })
  activeProjects!: number;
  @ApiProperty({
    type: [CandidateProjectResponse],
    description: 'Проекты из этого числа, которые видит читатель',
  })
  visibleProjects!: CandidateProjectResponse[];
  @ApiProperty({ description: 'Уже участник этого проекта' })
  inProject!: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Норматив «проектов одновременно»; только при workload.read, null — норматива нет. Ориентир, не запрет',
  })
  maxActiveProjects?: string | null;
}
export class PreliminaryTeamResponse {
  @ApiProperty() dealId!: string;
  @ApiProperty() dealNumber!: number;
  @ApiProperty() dealTitle!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty({ description: 'Действующих кандидатов подбора' })
  candidates!: number;
}
