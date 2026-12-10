import { Omittable } from '../../../../platform/http/omittable.decorator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsUUID, IsOptional } from 'class-validator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';

/** Сумма и состав не принимаются: сервер читает неизменяемый снимок расчёта. */
export class CalculatedProposalDto {
  @ApiPropertyOptional() @Omittable() @IsUUID() requestKey?: string;
  @ApiProperty() @IsUUID() calculationId!: string;
  @ApiProperty({ enum: ['INDIVIDUAL', 'FINAL'] })
  @IsIn(['INDIVIDUAL', 'FINAL'])
  kind!: 'INDIVIDUAL' | 'FINAL';
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  validUntil?: string | null;
}

export class ConfirmProposalDto extends VersionDto {
  @ApiProperty() @IsBusinessDate() confirmedOn!: string;
  @ApiProperty() @Text(4000) comment!: string;
}
