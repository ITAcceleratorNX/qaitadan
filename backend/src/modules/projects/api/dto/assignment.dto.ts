import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type {
  AssignmentFields,
  EndFields,
  ReplacementFields,
  ScopeHandover,
  ScopeLink,
  TransferFields,
} from '../../application/project.types';
export class AssignmentDto extends VersionDto implements AssignmentFields {
  @ApiProperty() @IsUUID() employeeId!: string;
  @ApiProperty() @IsUUID() projectRoleId!: string;
  @ApiPropertyOptional() @Omittable() @IsBusinessDate() validFrom?: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsBusinessDate()
  validTo?: string | null;
  @ApiPropertyOptional({
    description: 'Доля участия, %: больше 0 и не выше 100, до 4 знаков',
    default: '100',
  })
  @Omittable()
  @IsString()
  sharePercent?: string;
  @IdempotencyKey({ optional: true }) idempotencyKey?: string;
}
export class ScopeHandoverDto implements ScopeHandover {
  @ApiProperty({ format: 'uuid' }) @IsUUID() scopeItemId!: string;
  @ApiProperty({
    example: '3',
    description:
      'Сколько единиц плана получает новый исполнитель: не больше остатка без принятого и незакрытых задач',
  })
  @IsPositiveDecimal({ integer: 9, fraction: 3 })
  plannedVolume!: string;
}
/** Вызывается до проверки полей: в строке может быть что угодно. */
const scopeItemOf = (row: { scopeItemId?: unknown } | null) =>
  typeof row?.scopeItemId === 'string' ? row.scopeItemId.toLowerCase() : row;
export class ReplaceAssignmentDto
  extends AssignmentDto
  implements ReplacementFields
{
  @ApiProperty({ description: 'Причина замены, видна в истории команды' })
  @Text(1000)
  comment!: string;
  @ApiPropertyOptional({
    type: [ScopeHandoverDto],
    description:
      'Остаток плана, который переходит новому исполнителю. Принятое и незакрытые задачи остаются у прежнего',
  })
  @Omittable()
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique(scopeItemOf)
  @ValidateNested({ each: true })
  @Type(() => ScopeHandoverDto)
  handover?: ScopeHandoverDto[];
}
export class TransferAssignmentDto
  extends VersionDto
  implements TransferFields
{
  @ApiProperty({ description: 'Получатель' }) @IsUUID() employeeId!: string;
  @ApiProperty({ type: String, format: 'date', description: 'С какой даты' })
  @IsBusinessDate()
  validFrom!: string;
  @ApiProperty({ description: 'Передаваемая доля, %' })
  @IsString()
  sharePercent!: string;
  @ApiProperty({ description: 'Причина передачи' })
  @Text(1000)
  comment!: string;
  @ApiProperty({
    description: 'Ключ повтора: тот же запрос вернёт прежний результат',
  })
  @Text(100)
  idempotencyKey!: string;
}
export class PaymentTermChoiceDto extends VersionDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Условия оплаты сотрудника: базовые или индивидуальные этого назначения; null — «Не согласована»',
  })
  @IsOptional()
  @IsUUID()
  paymentTermId!: string | null;
  @ApiPropertyOptional({
    format: 'date',
    description:
      'С какой даты: прежние условия остаются до неё. Без даты исправляются условия с последней смены',
  })
  @Omittable()
  @IsBusinessDate()
  validFrom?: string;
  @ApiProperty({ description: 'Основание изменения' })
  @Text(1000)
  reason!: string;
  @IdempotencyKey({ optional: true }) idempotencyKey?: string;
}
export class EndAssignmentDto extends VersionDto implements EndFields {
  @ApiPropertyOptional({
    description:
      'Первый день без участника (этот день не оплачивается); по умолчанию — сегодня',
  })
  @Omittable()
  @IsBusinessDate()
  endsOn?: string;
  @ApiPropertyOptional({ enum: ['REMOVED', 'COMPLETED'], default: 'REMOVED' })
  @Omittable()
  @IsIn(['REMOVED', 'COMPLETED'])
  reason: 'REMOVED' | 'COMPLETED' = 'REMOVED';
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Причина' })
  @NullableText(1000)
  comment?: string | null;
}
export class ScopeAssignmentDto extends VersionDto implements ScopeLink {
  @ApiProperty() @IsUUID() scopeItemId!: string;
  @ApiProperty() @IsUUID() assignmentId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsPositiveDecimal({ integer: 9, fraction: 3 })
  plannedVolume?: string | null;
}
