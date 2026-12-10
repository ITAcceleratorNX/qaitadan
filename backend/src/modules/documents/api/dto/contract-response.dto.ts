import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';

export class ContractItemResponse {
  @ApiProperty() id!: string;
  @ApiProperty() lineNo!: number;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: enumCodes('serviceType') }) billingType!: string;
  @ApiProperty({ type: String, nullable: true }) workUnitId!: string | null;
  @ApiProperty({ type: String, nullable: true }) volume!: string | null;
  @ApiProperty() quantity!: string;
  @ApiPropertyOptional({ enum: enumCodes('contractItemSource') })
  source?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) serviceId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) packageId?:
    string | null;
  @ApiPropertyOptional() unitPrice?: string;
  @ApiPropertyOptional() totalPrice?: string;
}
export class ContractVersionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() contractId!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ enum: enumCodes('contractVersionStatus') }) status!: string;
  @ApiProperty({ type: String, nullable: true }) startsOn!: string | null;
  @ApiProperty({ type: String, nullable: true }) endsOn!: string | null;
  @ApiProperty({ type: Number, nullable: true }) periodLength!: number | null;
  @ApiProperty({ enum: enumCodes('periodUnit'), nullable: true }) periodUnit!:
    string | null;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [ContractItemResponse] }) items!: ContractItemResponse[];
  @ApiPropertyOptional() dealId?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) sourceProposalId?:
    string | null;
  @ApiPropertyOptional() currency?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) fxRate?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) fxRateDate?:
    string | null;
  @ApiPropertyOptional() amount?: string;
  @ApiPropertyOptional() amountKzt?: string;
  @ApiPropertyOptional() discountAmount?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) externalUrl?:
    string | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) lockedAt?: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) approvedAt?: Date | null;
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
  @ApiPropertyOptional({ type: String, nullable: true }) createdById?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) updatedById?:
    string | null;
}
export class ContractResponse {
  @ApiProperty() id!: string;
  @ApiProperty() number!: string;
  @ApiProperty({ enum: enumCodes('contractKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('contractStatus') }) status!: string;
  @ApiProperty({ type: String, nullable: true }) directionId!: string | null;
  @ApiProperty({ type: String, nullable: true }) parentContractId!:
    string | null;
  @ApiProperty({ type: Number, nullable: true }) appendixNo!: number | null;
  @ApiProperty({ type: String, nullable: true }) currentVersionId!:
    string | null;
  @ApiProperty() version!: number;
  @ApiPropertyOptional({ type: ContractVersionResponse, nullable: true })
  currentVersion?: ContractVersionResponse | null;
  @ApiPropertyOptional() clientId?: string;
  @ApiPropertyOptional() dealId?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) title?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) signedOn?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) signedById?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) signedDocumentUrl?:
    string | null;
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
  @ApiPropertyOptional({ type: String, nullable: true }) createdById?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) updatedById?:
    string | null;
}
export class CreatedContractResponse {
  @ApiProperty({ type: ContractResponse }) contract!: ContractResponse;
  @ApiProperty({ type: ContractVersionResponse })
  initialVersion!: ContractVersionResponse;
}
export class ContractApprovalResponse {
  @ApiProperty() id!: string;
  @ApiProperty() contractVersionId!: string;
  @ApiProperty() approverUserId!: string;
  @ApiProperty({ description: 'Роль, в качестве которой принято решение' })
  approverRoleId!: string;
  @ApiProperty({ description: 'Название роли на момент решения' })
  approverRoleName!: string;
  @ApiProperty({ enum: enumCodes('contractApprovalDecision') })
  decision!: string;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
  @ApiProperty({ type: Date, nullable: true }) decidedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}
export class DocumentResponse {
  @ApiProperty() id!: string;
  @ApiProperty() type!: string;
  @ApiProperty() fileName!: string;
  @ApiProperty({ type: String, nullable: true }) storageKey!: string | null;
  @ApiProperty({ type: String, nullable: true }) mimeType!: string | null;
  @ApiProperty({ type: Number, nullable: true }) sizeBytes!: number | null;
  @ApiProperty() uploadedAt!: Date;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: String, nullable: true }) dealId!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractId!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractVersionId!:
    string | null;
}
export class LaunchProblemResponse {
  @ApiProperty({
    description:
      'Код ошибки запуска: PROJECT_LAUNCH_START_MISSING, PROJECT_PERIOD_REQUIRED, PROJECT_LAUNCH_SCOPE_EMPTY, INTERNAL…',
  })
  code!: string;
  @ApiPropertyOptional() itemId?: string;
}
export class ProjectLaunchResponse {
  @ApiProperty({ enum: ['CREATED', 'EXISTS', 'BLOCKED'] }) status!: string;
  @ApiPropertyOptional() projectId?: string;
  @ApiPropertyOptional({ type: [LaunchProblemResponse] })
  problems?: LaunchProblemResponse[];
}
export class SignedContractResponse extends ContractResponse {
  @ApiProperty({
    type: ProjectLaunchResponse,
    nullable: true,
    description:
      'Итог запуска проекта по подписанию основного договора (ADR-27); null — приложение или запуск не подключён',
  })
  projectLaunch!: ProjectLaunchResponse | null;
}
