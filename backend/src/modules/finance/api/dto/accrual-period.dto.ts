import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { enumCodes } from '../../../directory';
import type { CalendarDayInput } from '../../application/work-calendar.service';
import type { AdjustmentInput } from '../../application/accrual-adjustments.service';
import { IsMoney } from '../../../../platform/money/is-money.decorator';

export class PeriodReasonDto extends VersionDto {
  @ApiProperty({ maxLength: 1000 }) @Text(1000) reason!: string;
}
export class BasisConfirmationDto extends VersionDto {
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 1000 })
  @NullableText(1000)
  comment?: string | null;
}
export class CalendarDayDto implements CalendarDayInput {
  @ApiProperty({
    description:
      'Рабочий ли день. Совпадение с обычным графиком (пн–пт) снимает исключение',
  })
  @IsBoolean()
  isWorking!: boolean;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 200,
    description: 'Название исключения: «Наурыз», «Рабочая суббота»',
  })
  @NullableText(200)
  name?: string | null;
}
export class CalendarUnconfirmDto {
  @ApiProperty({ maxLength: 1000 }) @Text(1000) reason!: string;
}

class PeriodLineTotalResponse {
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ enum: enumCodes('accrualStatus') }) status!: string;
  @ApiProperty() count!: number;
  @ApiProperty({ description: 'Сумма в тенге; строки без суммы не входят' })
  amountKzt!: string;
}
class PeriodBlockerResponse {
  @ApiProperty({ enum: enumCodes('accrualBlocker') }) code!: string;
  @ApiProperty() count!: number;
}
export class AccrualPeriodResponse {
  @ApiProperty({ example: '2026-12-01' }) month!: string;
  @ApiProperty({ enum: enumCodes('accrualPeriodStatus') }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: String, nullable: true }) confirmedById!: string | null;
  @ApiProperty({ type: Date, nullable: true }) confirmedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) closedById!: string | null;
  @ApiProperty({ type: Date, nullable: true }) closedAt!: Date | null;
  @ApiProperty({ type: String, nullable: true }) reopenReason!: string | null;
  @ApiPropertyOptional({ type: [PeriodLineTotalResponse] })
  lines?: PeriodLineTotalResponse[];
  @ApiPropertyOptional({ type: [PeriodBlockerResponse] })
  blockers?: PeriodBlockerResponse[];
}

class CalculationSummaryResponse {
  @ApiProperty() new!: number;
  @ApiProperty() changed!: number;
  @ApiProperty() unchanged!: number;
  @ApiProperty({ description: 'Утверждённые строки, расходящиеся с расчётом' })
  diverges!: number;
  @ApiProperty({ description: 'Черновики, которые расчёт отменит' })
  stale!: number;
  @ApiProperty({ description: 'Строки «Требует уточнения»' }) blocked!: number;
}
class CalculationItemResponse {
  @ApiProperty({ enum: ['NEW', 'CHANGED', 'UNCHANGED', 'DIVERGES', 'STALE'] })
  outcome!: string;
  @ApiProperty() idempotencyKey!: string;
  @ApiProperty({ enum: enumCodes('accrualKind') }) kind!: string;
  @ApiProperty({ type: String, nullable: true }) employeeId!: string | null;
  @ApiProperty({ type: String, nullable: true }) employeeName!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectPeriodId!:
    string | null;
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty({ enum: enumCodes('accrualStatus'), nullable: true })
  status!: string | null;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ type: String, nullable: true }) currency!: string | null;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), nullable: true })
  blockerCode!: string | null;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), isArray: true })
  blockers!: string[];
  @ApiProperty({ type: String, nullable: true }) factor!: string | null;
  @ApiProperty({ type: Number, nullable: true }) workingDays!: number | null;
  @ApiProperty({ type: Number, nullable: true }) monthWorkingDays!:
    number | null;
  @ApiProperty({ type: String, nullable: true }) storedId!: string | null;
  @ApiProperty({ enum: enumCodes('accrualStatus'), nullable: true })
  storedStatus!: string | null;
  @ApiProperty({ type: String, nullable: true }) storedAmount!: string | null;
}
export class MonthCalculationResponse {
  @ApiProperty({ example: '2026-12-01' }) month!: string;
  @ApiProperty({ type: CalculationSummaryResponse })
  summary!: CalculationSummaryResponse;
  @ApiProperty({ type: [CalculationItemResponse] })
  items!: CalculationItemResponse[];
}

export class CalendarDayResponse {
  @ApiProperty({ example: '2027-03-23' }) day!: string;
  @ApiProperty() isWorking!: boolean;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
}
export class ConfirmedMonthResponse {
  @ApiProperty({ example: '2027-03-01' }) month!: string;
  @ApiProperty() workingDays!: number;
  @ApiProperty() confirmedById!: string;
  @ApiProperty() confirmedAt!: Date;
}
export class CalendarUnconfirmedResponse {
  @ApiProperty({ example: '2027-03-01' }) month!: string;
  @ApiProperty({ enum: [false] }) confirmed!: false;
}
class CalendarMonthResponse {
  @ApiProperty({ example: '2027-03-01' }) month!: string;
  @ApiProperty({ description: 'Рабочие дни по текущим исключениям' })
  workingDays!: number;
  @ApiProperty({ type: ConfirmedMonthResponse, nullable: true })
  confirmed!: ConfirmedMonthResponse | null;
}
export class CalendarYearResponse {
  @ApiProperty() year!: number;
  @ApiProperty({ type: [CalendarMonthResponse] })
  months!: CalendarMonthResponse[];
  @ApiProperty({ type: [CalendarDayResponse] })
  exceptions!: CalendarDayResponse[];
}
export class AdjustmentDto implements AdjustmentInput {
  @ApiProperty({
    example: '-20000.00',
    description: 'Подписанная дельта в валюте исходной строки, не ноль',
  })
  @IsMoney({ allowNegative: true })
  amount!: string;
  @ApiProperty({ maxLength: 500 }) @Text(500) reason!: string;
}
