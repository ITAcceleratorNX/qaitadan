import { ApiProperty } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';

export class ProposalItemResponse {
  @ApiProperty() id!: string;
  @ApiProperty() proposalId!: string;
  @ApiProperty() lineNo!: number;
  @ApiProperty({ enum: enumCodes('proposalItemSource') }) source!: string;
  @ApiProperty({ type: String, nullable: true }) serviceId!: string | null;
  @ApiProperty({ type: String, nullable: true }) packageId!: string | null;
  @ApiProperty({ type: String, nullable: true }) parentItemId!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: enumCodes('serviceType') }) billingType!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) volume!: string | null;
  @ApiProperty() quantity!: string;
  @ApiProperty() unitPrice!: string;
  @ApiProperty() totalPrice!: string;
}
export class ProposalResponse {
  @ApiProperty({ type: String, nullable: true }) createdById!: string | null;
  @ApiProperty({ type: String, nullable: true }) updatedById!: string | null;
  @ApiProperty() id!: string;
  @ApiProperty() dealId!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ enum: enumCodes('proposalKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('proposalStatus') }) status!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: String, nullable: true }) fxRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) fxRateDate!: string | null;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() amountKzt!: string;
  @ApiProperty() discountAmount!: string;
  @ApiProperty({ type: String, nullable: true }) validUntil!: string | null;
  @ApiProperty({ type: Date, nullable: true }) lockedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) approvedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) approvedById!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: [ProposalItemResponse] }) items!: ProposalItemResponse[];
}
