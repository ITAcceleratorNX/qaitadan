import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes, PayRulesResponse } from '../../../directory';
import { ReferenceRefResponse } from '../../../../platform/reference-data';
export class AccrualBasisResponse {
  @ApiProperty({ type: String, nullable: true }) scheme!: string | null;
  @ApiProperty({ type: String, nullable: true }) currency!: string | null;
  @ApiProperty({ type: String, nullable: true }) fixedAmount!: string | null;
  @ApiProperty({ type: String, nullable: true }) perProjectAmount!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) unitRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
}
export class AccrualResponse {
  @ApiProperty() id!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectName!: string | null;
  @ApiProperty({ type: String, nullable: true }) reportingPeriodId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) projectPeriodId!:
    string | null;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() accrualMonth!: string;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: String, nullable: true }) fxRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) fxRateDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) amountKzt!: string | null;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), nullable: true })
  blockerCode!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentTermId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) taskAcceptanceId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) adjustsAccrualId?:
    string | null;
  @ApiPropertyOptional({ type: AccrualBasisResponse, nullable: true })
  basis?: AccrualBasisResponse | null;
}
export class FinancialParametersResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty() versionNo!: number;
  @ApiProperty() version!: number;
  @ApiProperty({ enum: enumCodes('financialParameterStatus') }) status!: string;
  @ApiProperty() effectiveFrom!: string;
  @ApiProperty({ type: String, nullable: true }) effectiveTo!: string | null;
  @ApiProperty() plannedProjectsCount!: number;
  @ApiProperty() avgAgencyCheck!: string;
  @ApiProperty() taxRate!: string;
  @ApiProperty({ enum: ['KZT'] }) currency!: 'KZT';
  @ApiProperty() plannedRevenue!: string;
  @ApiProperty() monthlyAdminExpenses!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Основание создания или последней правки черновика',
  })
  reason!: string | null;
  @ApiProperty() createdById!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Имя автора версии; null — учётной записи уже нет',
  })
  createdByName!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: String, nullable: true }) approvedById!: string | null;
  @ApiProperty({ type: Date, nullable: true }) approvedAt!: Date | null;
}
export class InvoiceResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty({ type: String, nullable: true }) periodId!: string | null;
  @ApiProperty() number!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ type: String, nullable: true }) issuedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) dueDate!: string | null;
}
export class PaymentResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty({ type: String, nullable: true }) invoiceId!: string | null;
  @ApiProperty({ type: String, nullable: true }) periodId!: string | null;
  @ApiProperty() amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty() paidAt!: string;
  @ApiProperty({ type: String, nullable: true }) method!: string | null;
}
export class ScheduleResponse {
  @ApiProperty() id!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty() dueDate!: string;
  @ApiProperty() isPaid!: boolean;
  @ApiProperty({ type: Date, nullable: true }) paidAt!: Date | null;
}

/** Условие оплаты сотрудника; суммы — строками (§11.7). */
export class PaymentTermTierResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fromVolume!: string;
  @ApiProperty({ type: String, nullable: true }) toVolume!: string | null;
  @ApiProperty() fromInclusive!: boolean;
  @ApiProperty() toInclusive!: boolean;
  @ApiProperty() rate!: string;
}

export class PaymentTermSpecializationResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class PaymentTermResponse extends PayRulesResponse {
  @ApiProperty() id!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Назначение индивидуальной ставки; пусто — базовые условия',
  })
  assignmentId!: string | null;
  @ApiProperty({ type: PaymentTermSpecializationResponse, nullable: true })
  specialization!: PaymentTermSpecializationResponse | null;
  @ApiProperty({ type: ReferenceRefResponse, nullable: true })
  direction!: ReferenceRefResponse | null;
  @ApiProperty({ type: String, nullable: true })
  baseRateCardId!: string | null;
  @ApiProperty({ type: Number, nullable: true })
  plannedProjectsPerPerson!: number | null;
  @ApiProperty() reason!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: String, nullable: true }) createdById!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Имя автора версии; null — учётной записи уже нет',
  })
  createdByName!: string | null;
  @ApiProperty({ enum: enumCodes('paymentScheme') }) scheme!: string;
  @ApiProperty({ type: String, nullable: true, example: '400000.00' })
  fixedAmount!: string | null;
  @ApiProperty({ type: String, nullable: true }) perProjectAmount!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) unitRate!: string | null;
  @ApiProperty({ type: ReferenceRefResponse, nullable: true })
  workUnit!: ReferenceRefResponse | null;
  @ApiProperty({ type: ReferenceRefResponse, nullable: true })
  tierUnit!: ReferenceRefResponse | null;
  @ApiProperty({ enum: enumCodes('paymentTierBasis') }) tierBasis!: string;
  @ApiProperty({ type: [PaymentTermTierResponse] })
  tiers!: PaymentTermTierResponse[];
  @ApiProperty({ example: 'KZT' }) currency!: string;
  @ApiProperty({ type: String, format: 'date' }) validFrom!: string;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  validTo!: string | null;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class ProjectRatesResponse {
  @ApiProperty({
    description: 'Назначения без ставки, в которых закреплены эти условия',
  })
  filled!: number;
  @ApiProperty({
    description: 'Назначения, которые остались без ставки: её выбирают вручную',
  })
  missing!: number;
}

export class SavedPaymentTermResponse extends PaymentTermResponse {
  @ApiProperty({ type: ProjectRatesResponse })
  projectRates!: ProjectRatesResponse;
}

export class ApplicablePaymentTermResponse extends PaymentTermResponse {
  @ApiProperty({ type: PaymentTermTierResponse, nullable: true })
  applicableTier!: PaymentTermTierResponse | null;
}
export class AccrualTotalByStatusResponse {
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() count!: number;
  @ApiProperty({ description: 'Сумма в тенге; строки без суммы не входят' })
  amountKzt!: string;
}
export class AccrualRegistryTotalsResponse {
  @ApiProperty() count!: number;
  @ApiProperty({ type: [AccrualTotalByStatusResponse] })
  byStatus!: AccrualTotalByStatusResponse[];
}
export class AccrualCalculationResponse {
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantity!: string | null;
  @ApiProperty({ type: String, nullable: true }) unitRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) factor!: string | null;
  @ApiProperty({ type: Number, nullable: true }) workingDays!: number | null;
  @ApiProperty({ type: Number, nullable: true }) monthWorkingDays!:
    number | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    description: 'Разбивка расчёта: штуки, тарифы, формула, блокеры',
  })
  breakdown!: unknown;
  @ApiProperty({ type: String, nullable: true }) formulaVersion!: string | null;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty({ type: String, nullable: true }) basisConfirmedById!:
    string | null;
  @ApiProperty({ type: Date, nullable: true }) basisConfirmedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) approvedById!: string | null;
  @ApiProperty({ type: Date, nullable: true }) approvedAt!: Date | null;
}
export class AccrualHistoryResponse {
  @ApiProperty() id!: string;
  @ApiProperty() occurredAt!: Date;
  @ApiProperty() action!: string;
  @ApiProperty({ type: String, nullable: true }) actorUserId!: string | null;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
  })
  changes!: unknown;
}
export class AccrualDetailResponse extends AccrualResponse {
  @ApiProperty({ type: [AccrualResponse] }) adjustments!: AccrualResponse[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Исходная сумма с неотменёнными корректировками',
  })
  adjustedAmount!: string | null;
  @ApiPropertyOptional({ type: AccrualCalculationResponse })
  calculation?: AccrualCalculationResponse;
  @ApiPropertyOptional({ type: [AccrualHistoryResponse] })
  history?: AccrualHistoryResponse[];
}
export class EmployeeAccrualGroupResponse {
  @ApiProperty() accrualMonth!: string;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectName!: string | null;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() count!: number;
  @ApiProperty() amountKzt!: string;
}
class ComparisonAmountsResponse {
  @ApiProperty() count!: number;
  @ApiProperty({ description: 'Сумма месяца, KZT' }) amountKzt!: string;
  @ApiProperty() baseCount!: number;
  @ApiProperty({ description: 'Сумма месяца сравнения, KZT' })
  baseAmountKzt!: string;
  @ApiProperty({ description: 'Разница: месяц минус месяц сравнения' })
  deltaKzt!: string;
}
class ComparisonRowResponse extends ComparisonAmountsResponse {
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
}
export class AccrualComparisonResponse {
  @ApiProperty() month!: string;
  @ApiProperty() baseMonth!: string;
  @ApiProperty({ type: [ComparisonRowResponse] })
  rows!: ComparisonRowResponse[];
  @ApiProperty({ type: ComparisonAmountsResponse })
  total!: ComparisonAmountsResponse;
}
