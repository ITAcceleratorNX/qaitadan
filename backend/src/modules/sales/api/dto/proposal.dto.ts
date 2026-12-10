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
  IsIn,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import { IsCurrency } from '../../../../platform/money/is-currency.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type { ProposalFields } from '../../application/sales.types';
import type { ProposalLine, ProposalKind } from '../../domain/proposal';
const VOLUME = { integer: 9, fraction: 3 };
const PROPOSAL_KINDS = ['INDIVIDUAL', 'FINAL'] as const;
export class ProposalItemDto implements ProposalLine {
  @ApiProperty({ enum: enumCodes('proposalItemSource') })
  @IsIn(enumCodes('proposalItemSource'))
  source!: ProposalLine['source'];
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
  billingType!: ProposalLine['billingType'];
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal(VOLUME)
  volume?: string | null;
  @ApiProperty({ type: String }) @IsPositiveDecimal(VOLUME) quantity!: string;
  @ApiProperty({ type: String }) @IsMoney() unitPrice!: string;
}
export class CreateProposalDto implements ProposalFields {
  // Версии расчёта создаёт только калькулятор (calculations.controller).
  @ApiProperty({ enum: PROPOSAL_KINDS })
  @IsIn(PROPOSAL_KINDS)
  kind!: Exclude<ProposalKind, 'CALCULATION' | 'GENERAL'>;
  @ApiProperty({ example: 'KZT' }) @IsCurrency() currency!: string;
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
  validUntil?: string | null;
  @ApiProperty({ type: [ProposalItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ProposalItemDto)
  items!: ProposalItemDto[];
}
/** Состав черновика заменяется целиком, под одной версией агрегата. */
export class ReplaceProposalDto extends IntersectionType(
  CreateProposalDto,
  VersionDto,
) {}
