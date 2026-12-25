import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { type EnumCode, enumCodes } from '../../../directory';
import type {
  PayPercentFields,
  PayPercentRecord,
} from '../../application/pay-percent.store';

/** numeric(7,4): до 999,9999 — измеренное значение выше 100 % не обрезается. */
const PERCENT = /^\d{1,3}(\.\d{1,4})?$/;

export class PayPercentDto extends VersionDto implements PayPercentFields {
  @ApiProperty({ format: 'uuid', description: 'Договорный период' })
  @IsUUID()
  projectPeriodId!: string;
  @ApiProperty({
    enum: enumCodes('payPercentSource'),
    nullable: true,
    description: 'Источник процента; null — как в условиях оплаты',
  })
  @IsOptional()
  @IsIn(enumCodes('payPercentSource'))
  source!: EnumCode<'payPercentSource'> | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '60',
    description:
      'Процентные пункты: 60 — это 60 %. Только при MANUAL, может быть больше 100',
  })
  @IsOptional()
  @Matches(PERCENT)
  percent?: string | null;
  @ApiProperty({ maxLength: 1000, description: 'Основание' })
  @Text(1000)
  reason!: string;
  @IdempotencyKey() idempotencyKey!: string;
}

export class PayPercentResponse implements PayPercentRecord {
  @ApiProperty() id!: string;
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty({ description: 'Номер решения в этом периоде' })
  versionNo!: number;
  @ApiProperty({
    enum: enumCodes('payPercentSource'),
    nullable: true,
    description: 'null — действует правило из условий оплаты',
  })
  source!: EnumCode<'payPercentSource'> | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Процентные пункты: 60 — это 60 %',
  })
  percent!: string | null;
  @ApiProperty() reason!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
