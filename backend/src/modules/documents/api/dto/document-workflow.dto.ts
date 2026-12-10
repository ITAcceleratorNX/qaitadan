import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text, NullableText } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
export class CreateTemplateDto {
  @ApiPropertyOptional() @Omittable() @IsUUID() requestKey?: string;
  @ApiProperty() @Text(200) name!: string;
  @ApiProperty() @IsUUID() documentId!: string;
  @ApiProperty() @IsBusinessDate() validFrom!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  validTo?: string | null;
  @ApiPropertyOptional() @Omittable() @IsUUID() templateKey?: string;
}
export class TemplateResponse {
  @ApiProperty() id!: string;
  @ApiProperty() templateKey!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty() name!: string;
  @ApiProperty() documentId!: string;
  @ApiProperty() validFrom!: string;
  @ApiProperty({ type: String, nullable: true }) validTo!: string | null;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: Date;
}
export class ReviewDto extends VersionDto {
  @ApiProperty({ enum: ['CLIENT', 'LEGAL', 'SENT'] })
  @IsIn(['CLIENT', 'LEGAL', 'SENT'])
  kind!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(200)
  clause?: string | null;
  @ApiProperty() @Text(4000) text!: string;
  @ApiProperty() @IsBusinessDate() receivedOn!: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() documentId?: string;
}
export class ReviewResponse {
  @ApiPropertyOptional() actorName?: string;
  @ApiProperty() id!: string;
  @ApiProperty() contractVersionId!: string;
  @ApiProperty() kind!: string;
  @ApiProperty({ type: String, nullable: true }) clause!: string | null;
  @ApiProperty() text!: string;
  @ApiProperty() receivedOn!: string;
  @ApiProperty({ type: String, nullable: true }) documentId!: string | null;
  @ApiProperty() actorId!: string;
  @ApiProperty() createdAt!: Date;
}
export class AgreementDto extends VersionDto {
  @ApiProperty() @IsBoolean() bothPartiesAgreed!: boolean;
}
