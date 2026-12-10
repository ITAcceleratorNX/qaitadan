import { ApiProperty } from '@nestjs/swagger';

export class ProposalScopeResponse {
  @ApiProperty({ type: String, nullable: true }) unitName!: string | null;
  @ApiProperty() name!: string;
  @ApiProperty() billingType!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) volume!: string | null;
  @ApiProperty() quantity!: string;
}

/** Белый список клиентского документа. Внутренние финансовые поля здесь отсутствуют. */
export class ProposalPreviewResponse {
  @ApiProperty({ type: String, nullable: true }) authorName!: string | null;
  @ApiProperty({ type: String, nullable: true }) directionName!: string | null;
  @ApiProperty() title!: string;
  @ApiProperty() dealTitle!: string;
  @ApiProperty() clientName!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty() number!: number;
  @ApiProperty() currency!: string;
  @ApiProperty() totalAmount!: string;
  @ApiProperty() projectPrice!: boolean;
  @ApiProperty({ type: String, nullable: true }) validUntil!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: [ProposalScopeResponse] })
  services!: ProposalScopeResponse[];
}
