import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  IsUrl,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsCurrency } from '../../../../platform/money/is-currency.decorator';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type {
  ContractDecision,
  ContractFilter,
  CreateContract,
} from '../../application/contracts.types';
import type {
  ContractKind,
  ContractStatus,
} from '../../domain/contract-policy';
import type {
  ContractLine,
  VersionFields,
} from '../../domain/contract-snapshot';

export class CreateContractDto implements CreateContract {
  @ApiProperty() @IsUUID() dealId!: string;
  @ApiPropertyOptional({ enum: enumCodes('contractKind'), default: 'CONTRACT' })
  @Omittable()
  @IsIn(enumCodes('contractKind'))
  kind?: ContractKind;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  parentContractId?: string | null;
  @ApiPropertyOptional() @Omittable() @IsUUID() sourceProposalId?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(200)
  title?: string | null;
}
export class ContractListQueryDto
  extends PageQueryDto
  implements ContractFilter
{
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() dealId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() clientId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional({ enum: enumCodes('contractKind') })
  @Omittable()
  @IsIn(enumCodes('contractKind'))
  kind?: ContractKind;
  @ApiPropertyOptional({ enum: enumCodes('contractStatus') })
  @Omittable()
  @IsIn(enumCodes('contractStatus'))
  status?: ContractStatus;
}
export class ContractTitleDto extends VersionDto {
  @ApiProperty({ type: String, nullable: true })
  @ValidateIf((_, value) => value !== null)
  @Text(200)
  title!: string | null;
}
export class ContractNumberDto extends VersionDto {
  @ApiProperty() @Text(100) number!: string;
}
export class SignContractDto extends VersionDto {
  @ApiProperty() @IsBusinessDate() signedOn!: string;
  @ApiProperty()
  @IsUUID()
  signedDocumentId!: string;
}
export class ContractDecisionDto
  extends VersionDto
  implements ContractDecision
{
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';
  @ApiPropertyOptional() @Omittable() @IsBoolean() bothPartiesAgreed?: boolean;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  comment?: string | null;
}
export class ContractItemDto implements ContractLine {
  @ApiProperty({ enum: enumCodes('contractItemSource') })
  @IsIn(enumCodes('contractItemSource'))
  source!: ContractLine['source'];
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  serviceId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  packageId?: string | null;
  @ApiProperty() @Text(200) name!: string;
  @ApiProperty({ enum: enumCodes('serviceType') })
  @IsIn(enumCodes('serviceType'))
  billingType!: ContractLine['billingType'];
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal({ integer: 9, fraction: 3 })
  volume?: string | null;
  @ApiProperty({ type: String })
  @IsPositiveDecimal({ integer: 9, fraction: 3 })
  quantity!: string;
  @ApiProperty({ type: String }) @IsMoney() unitPrice!: string;
}
export class ContractVersionFieldsDto implements VersionFields {
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  templateVersionId?: string | null;
  @ApiProperty() @IsCurrency() currency!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  fxRateDate?: string | null;
  @ApiPropertyOptional({ type: String, default: '0' })
  @Omittable()
  @IsMoney()
  discountAmount?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  startsOn?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  endsOn?: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  periodLength?: number | null;
  @ApiPropertyOptional({ enum: enumCodes('periodUnit'), nullable: true })
  @IsOptional()
  @IsIn(enumCodes('periodUnit'))
  periodUnit?: 'MONTH' | 'DAY' | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  @IsUrl({ protocols: ['https'], require_protocol: true, require_tld: false })
  externalUrl?: string | null;
  @ApiProperty({ type: [ContractItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ContractItemDto)
  items!: ContractItemDto[];
}
export class ReplaceContractVersionDto extends IntersectionType(
  ContractVersionFieldsDto,
  VersionDto,
) {}
export class ReturnDealDto extends VersionDto {
  @ApiProperty() @Text(2000) comment!: string;
}
