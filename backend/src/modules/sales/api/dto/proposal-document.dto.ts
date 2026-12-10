import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
export class GeneralProposalDto {
  @ApiProperty() @Text(200) title!: string;
  @ApiProperty() @Text(2000) reason!: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() requestKey?: string;
}
export class ReviseProposalDto extends VersionDto {
  @ApiProperty() @Text(2000) reason!: string;
}
export class EditGeneralProposalDto extends VersionDto {
  @ApiProperty() @Text(200) title!: string;
}
export class ProposalPdfResponse {
  @ApiProperty() fileName!: string;
  @ApiProperty() mimeType!: string;
  @ApiProperty() base64!: string;
}
