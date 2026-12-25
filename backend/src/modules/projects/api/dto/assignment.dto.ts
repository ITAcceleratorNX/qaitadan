import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import type {
  AssignmentFields,
  EndFields,
  ReplacementFields,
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
}
export class ReplaceAssignmentDto
  extends AssignmentDto
  implements ReplacementFields
{
  @ApiProperty({ description: 'Причина замены, видна в истории команды' })
  @Text(1000)
  comment!: string;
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
