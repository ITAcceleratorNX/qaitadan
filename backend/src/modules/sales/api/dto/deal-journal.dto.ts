import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { enumCodes } from '../../../directory';
import { DEAL_CHANGE_FIELDS } from '../../application/deal-changes';
import type { DealNoteInput } from '../../application/deal-notes.service';
import type { DealNoteKind } from '../../domain/deal-policy';

export class CreateDealNoteDto implements DealNoteInput {
  @ApiProperty({ enum: enumCodes('dealNoteKind') })
  @IsIn(enumCodes('dealNoteKind'))
  kind!: DealNoteKind;
  @ApiProperty() @Text(4000) text!: string;
}
export class DealNoteResponse {
  @ApiProperty() id!: string;
  @ApiProperty() dealId!: string;
  @ApiProperty({ enum: enumCodes('dealNoteKind') }) kind!: string;
  @ApiProperty({
    enum: enumCodes('dealStage'),
    description: 'Этап сделки на момент записи',
  })
  stage!: string;
  @ApiProperty() text!: string;
  @ApiProperty() createdById!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty() createdAt!: Date;
}
export class DealFieldChangeResponse {
  @ApiProperty({ enum: DEAL_CHANGE_FIELDS }) field!: string;
  @ApiProperty({ type: String, nullable: true }) from!: string | null;
  @ApiProperty({ type: String, nullable: true }) to!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) fromLabel?:
    string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) toLabel?:
    string | null;
}
export class DealChangeResponse {
  @ApiProperty({ description: 'Курсор, целое строкой' }) id!: string;
  @ApiProperty({ enum: ['CREATE', 'UPDATE', 'DELETE'] }) action!: string;
  @ApiProperty() occurredAt!: Date;
  @ApiProperty({ type: String, nullable: true }) actorUserId!: string | null;
  @ApiProperty({ type: String, nullable: true }) actorName!: string | null;
  @ApiProperty({ type: [DealFieldChangeResponse] })
  changes!: DealFieldChangeResponse[];
}
export class DealChangesQueryDto {
  @ApiPropertyOptional()
  @Omittable()
  @Matches(/^[1-9]\d{0,17}$/)
  after?: string;
}
