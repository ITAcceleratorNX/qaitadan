import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { enumCodes } from '../../../directory';
import { ClientRequisitesDto } from './client.dto';

export class ClientPrimaryContactResponse {
  @ApiProperty() fullName!: string;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
}
export class ClientResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ enum: enumCodes('clientType') }) type?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) legalName?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) binIin?: string | null;
  @ApiPropertyOptional({ type: ClientRequisitesDto, nullable: true })
  requisites?: ClientRequisitesDto | null;
  @ApiPropertyOptional({ type: String, nullable: true }) notes?: string | null;
  @ApiPropertyOptional() isActive?: boolean;
  @ApiPropertyOptional() version?: number;
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
  @ApiPropertyOptional({ description: 'Только в списке: видимые вам сделки' })
  deals?: number;
  @ApiPropertyOptional({ description: 'Только в списке: открытые из них' })
  openDeals?: number;
  @ApiPropertyOptional({
    type: ClientPrimaryContactResponse,
    nullable: true,
    description: 'Только в списке и с полной карточкой',
  })
  primaryContact?: ClientPrimaryContactResponse | null;
}
export class ContactResponse {
  @ApiProperty() id!: string;
  @ApiProperty() clientId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ type: String, nullable: true }) position!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ type: String, nullable: true }) email!: string | null;
  @ApiProperty() isPrimary!: boolean;
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: String, nullable: true }) consentGivenOn!: string | null;
  @ApiProperty({ enum: enumCodes('clientConsentBasis'), nullable: true })
  consentBasis!: string | null;
  @ApiProperty({ type: String, nullable: true }) consentDocumentRef!:
    string | null;
  @ApiProperty({ type: Date, nullable: true }) anonymizedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) anonymizedById!: string | null;
  @ApiProperty() version!: number;
  @ApiProperty({ type: String, nullable: true }) createdById!: string | null;
  @ApiProperty({ type: String, nullable: true }) updatedById!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}
export class DealResponse {
  @ApiPropertyOptional({ type: String, nullable: true }) createdById?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) updatedById?:
    string | null;
  @ApiProperty() id!: string;
  @ApiProperty() number!: number;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ enum: ['KZT'] }) currency!: string;
  @ApiPropertyOptional() title?: string;
  @ApiPropertyOptional() clientId?: string;
  @ApiPropertyOptional({
    description: 'Название клиента: только в списке и карточке',
  })
  clientName?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) contactId?:
    string | null;
  @ApiPropertyOptional() responsibleUserId?: string;
  @ApiPropertyOptional({
    description: 'Имя ответственного: только в списке и карточке',
  })
  responsibleName?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) directionId?:
    string | null;
  @ApiPropertyOptional({ enum: enumCodes('dealStage') }) stage?: string;
  @ApiPropertyOptional({ enum: enumCodes('dealStatus') }) status?: string;
  @ApiPropertyOptional({ type: String, nullable: true }) expectedCloseOn?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) lostReasonId?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) lostComment?:
    string | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) lostAt?: Date | null;
  @ApiPropertyOptional({ type: Date, nullable: true }) wonAt?: Date | null;
  @ApiPropertyOptional({ type: String, nullable: true }) approvedProposalId?:
    string | null;
  @ApiPropertyOptional() version?: number;
  @ApiPropertyOptional() createdAt?: Date;
  @ApiPropertyOptional() updatedAt?: Date;
}
export class StageHistoryResponse {
  @ApiProperty({ description: 'Курсор, целое строкой' }) id!: string;
  @ApiProperty() dealId!: string;
  @ApiProperty({ enum: enumCodes('dealStage'), nullable: true }) fromStage!:
    string | null;
  @ApiProperty({ enum: enumCodes('dealStage') }) toStage!: string;
  @ApiProperty({ enum: enumCodes('dealStatus'), nullable: true }) fromStatus!:
    string | null;
  @ApiProperty({ enum: enumCodes('dealStatus') }) toStatus!: string;
  @ApiProperty() changedById!: string;
  @ApiProperty() changedByName!: string;
  @ApiProperty() changedAt!: Date;
  @ApiProperty({ type: String, nullable: true }) comment!: string | null;
}
