import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { PageQueryDto } from '../../../../platform/http/page';
import { QueryBoolean } from '../../../../platform/http/query-boolean.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import {
  RECIPIENT_TYPES,
  type RecipientType,
  type RegistryFilter,
} from '../../application/production-payroll/payroll-registry';
import type { PayrollRunsFilter } from '../../application/production-payroll/payroll-runs-query';

export class PayrollRunsQueryDto
  extends PageQueryDto
  implements PayrollRunsFilter
{
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @ApiProperty({ example: '2027-01-01' })
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
}

export class PayrollRegistryFilterDto implements RegistryFilter {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Только составляющие проекта, без общего оклада',
  })
  @Omittable()
  @IsUUID()
  projectId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @Omittable()
  @IsUUID()
  employeeId?: string;
  @ApiPropertyOptional({ enum: RECIPIENT_TYPES })
  @Omittable()
  @IsIn(RECIPIENT_TYPES)
  recipientType?: RecipientType;
  @ApiPropertyOptional({ description: 'Часть имени получателя' })
  @Omittable()
  @Text(200)
  q?: string;
  @ApiPropertyOptional({
    enum: enumCodes('payrollLineState'),
    description:
      'В реестре и итогах — получатели, у которых есть такая строка; в расшифровке — сами строки',
  })
  @Omittable()
  @IsIn(enumCodes('payrollLineState'))
  state?: EnumCode<'payrollLineState'>;
  @ApiPropertyOptional({
    description: 'true — утверждённая сумма разошлась с новым расчётом',
  })
  @Omittable()
  @QueryBoolean()
  diverges?: boolean;
}
export class PayrollRegistryQueryDto extends IntersectionType(
  PageQueryDto,
  PayrollRegistryFilterDto,
) {}
export class PayrollLinesQueryDto extends PayrollRegistryQueryDto {
  @ApiPropertyOptional({
    description: 'true — строки прежней версии, которых в этой уже нет',
  })
  @Omittable()
  @QueryBoolean()
  removed?: boolean;
}

/** Рассчитанные суммы и число строк по состояниям. */
class PayrollSumsResponse {
  @ApiProperty() salary!: string;
  @ApiProperty() projectRate!: string;
  @ApiProperty() pieces!: string;
  @ApiProperty() commission!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty({
    description: 'Всё, кроме общего оклада: переменная часть направления',
  })
  variable!: string;
  @ApiProperty() total!: string;
  @ApiProperty() calculated!: number;
  @ApiProperty() needsClarification!: number;
  @ApiProperty() awaitingEvent!: number;
  @ApiProperty() notApplicable!: number;
  @ApiProperty({
    description: 'Утверждённые строки, у которых новый расчёт другой',
  })
  diverging!: number;
}

export class PayrollRecipientResponse extends PayrollSumsResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ enum: RECIPIENT_TYPES }) recipientType!: RecipientType;
  @ApiProperty({
    description: 'Оклад общий: сотрудник состоит и в других направлениях',
  })
  isSalaryShared!: boolean;
  @ApiProperty({ description: 'false — есть строки «Требует уточнения»' })
  isComplete!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма прежней версии; null — прежней версии нет',
  })
  previousTotal!: string | null;
  @ApiProperty({ type: String, nullable: true }) change!: string | null;
}

export class PayrollGroupTotalsResponse extends PayrollSumsResponse {
  @ApiProperty({ enum: RECIPIENT_TYPES }) recipientType!: RecipientType;
  @ApiProperty() recipientCount!: number;
}

export class PayrollRegistryTotalsResponse {
  @ApiProperty() runId!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ description: 'false — уже есть более новая версия' })
  isCurrent!: boolean;
  @ApiProperty({
    description: 'false — есть пропуски, итог не окончательный',
  })
  isComplete!: boolean;
  @ApiProperty({ type: PayrollGroupTotalsResponse })
  employees!: PayrollGroupTotalsResponse;
  @ApiProperty({ type: PayrollGroupTotalsResponse })
  partners!: PayrollGroupTotalsResponse;
  @ApiProperty() total!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Итог прежней версии по той же выборке; null — её нет или выбран отбор по состоянию',
  })
  previousTotal!: string | null;
  @ApiProperty({ type: String, nullable: true }) change!: string | null;
  @ApiProperty({ description: 'Строк, которые не вошли в сумму' })
  excluded!: number;
  @ApiProperty() needsClarification!: number;
  @ApiProperty() awaitingEvent!: number;
  @ApiProperty() notApplicable!: number;
  @ApiProperty() diverging!: number;
}

class PayrollNamedResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
class PayrollPersonResponse extends PayrollNamedResponse {
  @ApiProperty({ enum: RECIPIENT_TYPES }) type!: RecipientType;
}
export class PayrollRegistryOptionsResponse {
  @ApiProperty({ type: [PayrollNamedResponse] })
  projects!: PayrollNamedResponse[];
  @ApiProperty({ type: [PayrollPersonResponse] })
  recipients!: PayrollPersonResponse[];
}
