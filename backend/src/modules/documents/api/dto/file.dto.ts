import { PageQueryDto } from '../../../../platform/http/page';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBase64, IsIn, IsUUID, MaxLength } from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
export const FILE_TYPES = [
  'PROPOSAL',
  'CONFIRMATION',
  'CONTRACT_DRAFT',
  'APPENDIX',
  'SIGNED',
  'COMMENT',
  'TEMPLATE',
] as const;
export class UploadFileDto {
  @ApiProperty() @Text(255) fileName!: string;
  @ApiProperty() @IsBase64() @MaxLength(6990508) base64!: string;
  @ApiProperty({ enum: FILE_TYPES })
  @IsIn(FILE_TYPES)
  type!: (typeof FILE_TYPES)[number];
  @ApiPropertyOptional() @Omittable() @IsUUID() dealId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() proposalId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() contractVersionId?: string;
}
export class FileListDto extends PageQueryDto {
  @ApiProperty() @IsUUID() dealId!: string;
}
export class PrivateFileResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fileName!: string;
  @ApiProperty() type!: string;
  @ApiProperty({ type: String, nullable: true }) mimeType!: string | null;
  @ApiProperty({ type: Number, nullable: true }) sizeBytes!: number | null;
  @ApiProperty() uploadedAt!: Date;
  @ApiProperty({ type: String, nullable: true }) proposalId!: string | null;
  @ApiProperty({ type: String, nullable: true }) contractVersionId!:
    string | null;
}
export class FileDownloadResponse {
  @ApiProperty() fileName!: string;
  @ApiProperty() mimeType!: string;
  @ApiProperty() base64!: string;
}
