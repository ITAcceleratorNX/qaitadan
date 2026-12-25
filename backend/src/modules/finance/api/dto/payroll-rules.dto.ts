import { ApiProperty, IntersectionType, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsIn,
  IsUUID,
  Matches,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../../../platform/http/page';
import { Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import type { PayrollRules } from '../../domain/payroll-rules';

const FIRST_DAY = /^\d{4}-\d{2}-01$/;

export class PayrollRulesDto implements PayrollRules {
  @ApiProperty({
    enum: enumCodes('payrollCalendar'),
    description: 'Дни, по которым делится ставка за договорный период',
  })
  @IsIn(enumCodes('payrollCalendar'))
  periodRateCalendar!: EnumCode<'payrollCalendar'>;
  @ApiProperty({
    enum: enumCodes('payrollCalendar'),
    description: 'Дни, по которым делится ставка за месяц',
  })
  @IsIn(enumCodes('payrollCalendar'))
  monthlyRateCalendar!: EnumCode<'payrollCalendar'>;
  @ApiProperty({
    enum: enumCodes('partialMonthSalary'),
    description: 'Оклад в месяц приёма',
  })
  @IsIn(enumCodes('partialMonthSalary'))
  salaryHireMonth!: EnumCode<'partialMonthSalary'>;
  @ApiProperty({
    enum: enumCodes('partialMonthSalary'),
    description: 'Оклад в месяц увольнения',
  })
  @IsIn(enumCodes('partialMonthSalary'))
  salaryDismissalMonth!: EnumCode<'partialMonthSalary'>;
  @ApiProperty({
    enum: enumCodes('partialMonthSalary'),
    description: 'Оклад, изменённый внутри месяца',
  })
  @IsIn(enumCodes('partialMonthSalary'))
  salaryChangeMonth!: EnumCode<'partialMonthSalary'>;
  @ApiProperty({
    enum: enumCodes('percentCarryover'),
    description: 'Остаток, который зависит от ещё неизвестного процента',
  })
  @IsIn(enumCodes('percentCarryover'))
  percentCarryover!: EnumCode<'percentCarryover'>;
  @ApiProperty({
    enum: enumCodes('manualPercentNextPeriod'),
    description: 'Ручной процент в следующем договорном периоде',
  })
  @IsIn(enumCodes('manualPercentNextPeriod'))
  manualPercentNextPeriod!: EnumCode<'manualPercentNextPeriod'>;
  @ApiProperty({
    description: 'Можно ли утвердить ведомость, в которой есть своя строка',
  })
  @IsBoolean()
  statementSelfApproval!: boolean;
}

export class PayrollRulesListQueryDto extends PageQueryDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
}

export class PayrollRulesMonthQueryDto extends PickType(
  PayrollRulesListQueryDto,
  ['directionId'] as const,
) {
  @ApiProperty({ example: '2027-01-01', description: 'Первое число месяца' })
  @IsBusinessDate()
  @Matches(FIRST_DAY)
  month!: string;
}

class PayrollRulesFieldsDto {
  @ApiProperty({
    example: '2027-01-01',
    description: 'С какого месяца действует версия: первое число',
  })
  @IsBusinessDate()
  @Matches(FIRST_DAY)
  effectiveMonth!: string;
  @ApiProperty({ type: PayrollRulesDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PayrollRulesDto)
  rules!: PayrollRulesDto;
  @ApiProperty({ maxLength: 1000, description: 'Основание' })
  @Text(1000)
  reason!: string;
}

export class CreatePayrollRulesDto extends PayrollRulesFieldsDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @IdempotencyKey() idempotencyKey!: string;
}

export class UpdatePayrollRulesDto extends IntersectionType(
  PayrollRulesFieldsDto,
  VersionDto,
) {}

export class PublishPayrollRulesDto extends VersionDto {
  @ApiProperty({ maxLength: 1000, description: 'Причина публикации' })
  @Text(1000)
  reason!: string;
  @IdempotencyKey() idempotencyKey!: string;
}

export class PayrollRulesVersionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({ example: '2027-01-01' }) effectiveMonth!: string;
  @ApiProperty({ enum: enumCodes('payrollRuleStatus') })
  status!: EnumCode<'payrollRuleStatus'>;
  @ApiProperty({ type: PayrollRulesDto }) rules!: PayrollRulesDto;
  @ApiProperty() reason!: string;
  @ApiProperty() version!: number;
  @ApiProperty() createdByName!: string;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: String, nullable: true })
  publishedByName!: string | null;
  @ApiProperty({ type: Date, nullable: true }) publishedAt!: Date | null;
}

export class EffectivePayrollRulesResponse {
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty({ type: PayrollRulesDto }) rules!: PayrollRulesDto;
  @ApiProperty({
    type: PayrollRulesVersionResponse,
    nullable: true,
    description: 'null — версий ещё нет, действуют начальные правила',
  })
  version!: PayrollRulesVersionResponse | null;
  @ApiProperty({
    type: PayrollRulesVersionResponse,
    nullable: true,
    description: 'Черновик направления; он на расчёт не влияет',
  })
  draft!: PayrollRulesVersionResponse | null;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '2027-01-01',
    description:
      'Первый месяц для новой версии: более ранние подтверждены или закрыты. null — ограничений нет',
  })
  earliestMonth!: string | null;
}
