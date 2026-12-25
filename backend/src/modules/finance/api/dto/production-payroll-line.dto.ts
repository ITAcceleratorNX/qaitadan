import { ApiProperty } from '@nestjs/swagger';
import { type EnumCode, enumCodes } from '../../../directory';
import {
  RECIPIENT_TYPES,
  type RecipientType,
} from '../../application/production-payroll/payroll-registry';
import {
  DIVERGENCE_REASONS,
  type DivergenceReason,
  type LineBasis,
} from '../../domain/production-payroll';

class PayrollDatesResponse {
  @ApiProperty({ example: '2027-01-01' }) from!: string;
  @ApiProperty({ example: '2027-01-31' }) to!: string;
}
class PayrollBasisVolumeResponse {
  @ApiProperty() itemName!: string;
  @ApiProperty({ type: String, nullable: true }) plan!: string | null;
  @ApiProperty() accepted!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Доля плана, которая приходится на месяц: у ставки за месяц',
  })
  monthPlan!: string | null;
  @ApiProperty({ type: String, nullable: true })
  acceptedInMonth!: string | null;
}
class PayrollBasisPercentResponse {
  @ApiProperty({ enum: enumCodes('payPercentSource'), nullable: true })
  source!: EnumCode<'payPercentSource'> | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Измеренный процент без обрезки',
  })
  measured!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Процент, на который умножена ставка',
  })
  payable!: string | null;
  @ApiProperty({ enum: enumCodes('overLimitRule'), nullable: true })
  overLimitRule!: EnumCode<'overLimitRule'> | null;
  @ApiProperty({ type: String, nullable: true }) choiceReason!: string | null;
}
class PayrollBasisMonthResponse extends PayrollDatesResponse {
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty({ type: Number, nullable: true }) workingDays!: number | null;
  @ApiProperty() amount!: string;
}
class PayrollBasisSalaryPartResponse extends PayrollDatesResponse {
  @ApiProperty() paymentTermId!: string;
  @ApiProperty({ type: String, nullable: true }) fixedAmount!: string | null;
  @ApiProperty({ type: Number, nullable: true }) workingDays!: number | null;
  @ApiProperty({ type: Number, nullable: true }) wholeDays!: number | null;
}
class PayrollBasisCommissionResponse {
  @ApiProperty({ enum: enumCodes('commissionBase'), nullable: true })
  base!: EnumCode<'commissionBase'> | null;
  @ApiProperty({ type: String, nullable: true }) baseAmount!: string | null;
  @ApiProperty({ type: String, nullable: true }) percent!: string | null;
  @ApiProperty({ enum: enumCodes('commissionEvent'), nullable: true })
  event!: EnumCode<'commissionEvent'> | null;
  @ApiProperty({ type: String, nullable: true }) eventOn!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма договора: подсказка, пока база не подтверждена',
  })
  contractAmount!: string | null;
  @ApiProperty() isProlongation!: boolean;
}
class PayrollBasisAdjustmentResponse {
  @ApiProperty() amount!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Ключ исходной строки; null — общая поправка',
  })
  sourceKey!: string | null;
}
class PayrollBasisCarryoverResponse {
  @ApiProperty() amount!: string;
  @ApiProperty() calculatedAmount!: string;
}
export class PayrollLineBasisResponse implements LineBasis {
  @ApiProperty({ example: 'rate × workingDays / wholeDays × percent / 100' })
  formula!: string;
  @ApiProperty({ enum: enumCodes('paymentScheme'), nullable: true })
  scheme!: EnumCode<'paymentScheme'> | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Ставка за проект или единицу, оклад — в валюте условий',
  })
  rate!: string | null;
  @ApiProperty({ enum: enumCodes('paymentRateBasis'), nullable: true })
  rateBasis!: EnumCode<'paymentRateBasis'> | null;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: String, nullable: true })
  amountInCurrency!: string | null;
  @ApiProperty({ type: String, nullable: true }) fxRate!: string | null;
  @ApiProperty({ type: String, nullable: true }) fxRateDate!: string | null;
  @ApiProperty({ type: String, nullable: true }) quantity!: string | null;
  @ApiProperty({ type: PayrollDatesResponse, nullable: true })
  period!: PayrollDatesResponse | null;
  @ApiProperty({
    type: PayrollDatesResponse,
    nullable: true,
    description: 'Часть периода, за которую начислена строка',
  })
  part!: PayrollDatesResponse | null;
  @ApiProperty({ type: Number, nullable: true }) workingDays!: number | null;
  @ApiProperty({ type: Number, nullable: true }) wholeDays!: number | null;
  @ApiProperty({
    type: [PayrollBasisMonthResponse],
    description: 'Ставка за договорный период по месяцам',
  })
  months!: PayrollBasisMonthResponse[];
  @ApiProperty({
    type: PayrollBasisCarryoverResponse,
    nullable: true,
    description:
      'Сумму закрепило закрытие прошлого месяца, новый расчёт дал бы другую; null — совпадают',
  })
  carryover!: PayrollBasisCarryoverResponse | null;
  @ApiProperty({ type: PayrollBasisPercentResponse, nullable: true })
  percent!: PayrollBasisPercentResponse | null;
  @ApiProperty({ type: [PayrollBasisVolumeResponse] })
  volumes!: PayrollBasisVolumeResponse[];
  @ApiProperty({ type: String, nullable: true }) acceptedOn!: string | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Номер ролика в принятой работе',
  })
  unitNo!: number | null;
  @ApiProperty({ type: Number, nullable: true })
  durationSeconds!: number | null;
  @ApiProperty({ type: [PayrollBasisSalaryPartResponse] })
  salaryParts!: PayrollBasisSalaryPartResponse[];
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма оклада за неполный месяц, которую внёс финансист',
  })
  enteredAmount!: string | null;
  @ApiProperty({ type: PayrollBasisCommissionResponse, nullable: true })
  commission!: PayrollBasisCommissionResponse | null;
  @ApiProperty({ type: PayrollBasisAdjustmentResponse, nullable: true })
  adjustment!: PayrollBasisAdjustmentResponse | null;
  @ApiProperty({
    type: [String],
    description: 'Подходящие версии условий, между которыми выбирает человек',
  })
  candidateTermIds!: string[];
}

export class PayrollLineRecipientResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: RECIPIENT_TYPES }) type!: RecipientType;
}
export class PayrollLineProjectResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
class PayrollLinePeriodResponse {
  @ApiProperty() id!: string;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
}
class PayrollLineAssignmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty() validFrom!: string;
  @ApiProperty({ type: String, nullable: true }) validTo!: string | null;
}
class PayrollLineTermResponse {
  @ApiProperty() id!: string;
  @ApiProperty() version!: number;
  @ApiProperty() validFrom!: string;
  @ApiProperty({ enum: enumCodes('paymentScheme') })
  scheme!: EnumCode<'paymentScheme'>;
}
class PayrollLineTaskResponse {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
}
class PayrollLinePreviousResponse {
  @ApiProperty() versionNo!: number;
  @ApiProperty({ enum: enumCodes('payrollLineState') })
  state!: EnumCode<'payrollLineState'>;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
}
class PayrollLineDivergenceResponse {
  @ApiProperty({
    enum: DIVERGENCE_REASONS,
    description:
      'AMOUNT_CHANGED — новый расчёт другой; NO_BASIS — основания больше нет; MONTH_LOCKED — основание появилось после подтверждения месяца',
  })
  reason!: DivergenceReason;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), isArray: true })
  gaps!: EnumCode<'accrualBlocker'>[];
}
class PayrollLineLinksResponse {
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) taskId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сотрудник, чьи условия оплаты открыть',
  })
  termsEmployeeId!: string | null;
}

/** Основание, сумма и ссылки: одинаковы у строки расчёта и у строки ведомости. */
export class PayrollLineCommonResponse {
  @ApiProperty({
    description: 'Ключ основания: один и тот же во всех версиях расчёта',
  })
  key!: string;
  @ApiProperty({ enum: enumCodes('accrualKind') })
  kind!: EnumCode<'accrualKind'>;
  @ApiProperty({ enum: enumCodes('payrollLineState') })
  state!: EnumCode<'payrollLineState'>;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'В тенге; null — суммы нет',
  })
  amount!: string | null;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), isArray: true })
  gaps!: EnumCode<'accrualBlocker'>[];
  @ApiProperty({ type: String, nullable: true }) accrualId!: string | null;
  @ApiProperty({ enum: enumCodes('accrualStatus'), nullable: true })
  accrualStatus!: EnumCode<'accrualStatus'> | null;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Версия начисления: нужна, чтобы снять поправку',
  })
  accrualVersion!: number | null;
  @ApiProperty({ type: PayrollLineRecipientResponse })
  recipient!: PayrollLineRecipientResponse;
  @ApiProperty({ type: PayrollLineProjectResponse, nullable: true })
  project!: PayrollLineProjectResponse | null;
  @ApiProperty({ type: PayrollLinePeriodResponse, nullable: true })
  period!: PayrollLinePeriodResponse | null;
  @ApiProperty({ type: PayrollLineAssignmentResponse, nullable: true })
  assignment!: PayrollLineAssignmentResponse | null;
  @ApiProperty({ type: PayrollLineTermResponse, nullable: true })
  term!: PayrollLineTermResponse | null;
  @ApiProperty({ type: PayrollLineTaskResponse, nullable: true })
  task!: PayrollLineTaskResponse | null;
  @ApiProperty({ type: PayrollLineBasisResponse })
  basis!: PayrollLineBasisResponse;
  @ApiProperty({ type: PayrollLineLinksResponse })
  links!: PayrollLineLinksResponse;
}

export class ProductionPayrollLineResponse extends PayrollLineCommonResponse {
  @ApiProperty({ description: 'Сумма утверждена, расчёт её не меняет' })
  isProtected!: boolean;
  @ApiProperty() diverges!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма нового расчёта, если она разошлась с утверждённой',
  })
  calculatedAmount!: string | null;
  @ApiProperty({ type: PayrollLineDivergenceResponse, nullable: true })
  divergence!: PayrollLineDivergenceResponse | null;
  @ApiProperty({
    type: PayrollLinePreviousResponse,
    nullable: true,
    description: 'Последняя версия, в которой строка была другой',
  })
  previous!: PayrollLinePreviousResponse | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Разница с прежней суммой',
  })
  change!: string | null;
}
