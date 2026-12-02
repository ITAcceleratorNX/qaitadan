import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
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
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) reportingPeriodId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) projectPeriodId!:
    string | null;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() accrualMonth!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: String, nullable: true }) fxRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) fxRateDate!: string | null;
  @ApiProperty() amountKzt!: string;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiPropertyOptional({ type: String, nullable: true }) paymentTermId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) taskAcceptanceId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) reversesAccrualId?:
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
