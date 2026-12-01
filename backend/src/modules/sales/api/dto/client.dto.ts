import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  Matches,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../../../platform/http/page';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes } from '../../../directory';
import type {
  ClientFields,
  ClientRequisites,
  ContactFields,
} from '../../application/sales.types';

export class ClientRequisitesDto implements ClientRequisites {
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(500)
  address?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(200)
  bankName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(34)
  iban?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(11)
  bic?: string | null;
}
export class CreateClientDto implements ClientFields {
  @ApiProperty() @Text(200) name!: string;
  @ApiProperty({ enum: enumCodes('clientType') })
  @IsIn(enumCodes('clientType'))
  type!: ClientFields['type'];
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(300)
  legalName?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(12)
  @Matches(/^\d{12}$/)
  binIin?: string | null;
  @ApiPropertyOptional({ type: ClientRequisitesDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ClientRequisitesDto)
  requisites?: ClientRequisitesDto | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(2000)
  notes?: string | null;
  @ApiPropertyOptional() @Omittable() @IsBoolean() isActive?: boolean;
}
export class UpdateClientDto extends IntersectionType(
  PartialType(CreateClientDto, { skipNullProperties: false }),
  VersionDto,
) {}
export class ClientConsentDto {
  @ApiProperty() @IsBusinessDate() givenOn!: string;
  @ApiProperty({ enum: enumCodes('clientConsentBasis') })
  @IsIn(enumCodes('clientConsentBasis'))
  basis!: 'CONTRACT' | 'WRITTEN' | 'OTHER';
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(300)
  documentRef?: string | null;
}
export class CreateContactDto implements ContactFields {
  @ApiProperty() @Text(200) fullName!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(100)
  position?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(50)
  phone?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(254)
  @IsEmail()
  email?: string | null;
  @ApiPropertyOptional() @Omittable() @IsBoolean() isPrimary?: boolean;
  @ApiPropertyOptional() @Omittable() @IsBoolean() isActive?: boolean;
  @ApiPropertyOptional({ type: ClientConsentDto, nullable: true })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => ClientConsentDto)
  consent?: ClientConsentDto | null;
}
export class UpdateContactDto extends IntersectionType(
  PartialType(CreateContactDto, { skipNullProperties: false }),
  VersionDto,
) {}
export class AnonymizeContactDto {
  @ApiProperty({
    description: 'Основание без персональных данных: оно останется в журнале',
  })
  @Text(500)
  reason!: string;
}

export class ClientListQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @Omittable() @Text(200) q?: string;
  @ApiPropertyOptional({ enum: ['active', 'archived', 'all'] })
  @Omittable()
  @IsIn(['active', 'archived', 'all'])
  status?: 'active' | 'archived' | 'all';
}
