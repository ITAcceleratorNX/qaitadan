import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Matches, Min, ValidateIf } from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { VersionDto } from '../../../../platform/http/version.dto';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import type { CommissionFactsInput } from '../../application/production-payroll/commission-facts.service';
import type { PayrollAdjustmentInput } from '../../application/production-payroll/payroll-adjustments.service';
import type { SalaryAmountInput } from '../../application/production-payroll/salary-amounts.service';

const FIRST_DAY = /^\d{4}-\d{2}-01$/;
/** Поле обязательно, но может быть null: пропуск и «нет значения» — разные ответы. */
const Nullable = () => ValidateIf((_, value) => value !== null);

export class PayrollAdjustmentDto implements PayrollAdjustmentInput {
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @ApiProperty({
    example: '2027-01-01',
    description: 'Открытый месяц, в сумму которого войдёт поправка',
  })
  @IsBusinessDate()
  @Matches(FIRST_DAY)
  month!: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() employeeId!: string;
  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      'Начисление, которое исправляет поправка: утверждённое или черновик того же месяца; null — общая поправка сотрудника',
  })
  @Nullable()
  @IsUUID()
  accrualId!: string | null;
  @ApiProperty({
    example: '-5000.00',
    description:
      'Со знаком, не ноль; у начисления — в его валюте, у общей поправки — в тенге',
  })
  @IsMoney({ allowNegative: true })
  amount!: string;
  @ApiProperty({ maxLength: 500 }) @Text(500) reason!: string;
  @IdempotencyKey() idempotencyKey!: string;
}

export class CancelPayrollAdjustmentDto extends VersionDto {
  @ApiProperty({ maxLength: 1000 }) @Text(1000) reason!: string;
}

export class ProductionAdjustmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty() employeeId!: string;
  @ApiProperty({ type: String, nullable: true }) accrualId!: string | null;
  @ApiProperty({ enum: enumCodes('accrualStatus') })
  status!: EnumCode<'accrualStatus'>;
  @ApiProperty() currency!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() reason!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty() version!: number;
}

class FactVersionDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    description: 'versionNo действующей записи; null — записи ещё нет',
  })
  @Nullable()
  @IsInt()
  @Min(1)
  expectedVersion!: number | null;
  @ApiProperty({ maxLength: 1000, description: 'Основание' })
  @Text(1000)
  reason!: string;
}

export class CommissionFactsDto
  extends FactVersionDto
  implements CommissionFactsInput
{
  @ApiProperty({
    type: String,
    nullable: true,
    example: '2027-01-15',
    description: 'День, когда клиент оплатил; null — оплаты ещё не было',
  })
  @Nullable()
  @IsBusinessDate()
  clientPaidOn!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '400000.00',
    description: 'База комиссии в тенге; null — не подтверждена',
  })
  @Nullable()
  @IsMoney()
  baseAmount!: string | null;
}

export class SalaryAmountDto
  extends FactVersionDto
  implements SalaryAmountInput
{
  @ApiProperty({
    type: String,
    nullable: true,
    example: '150000.00',
    description:
      'Оклад за неполный месяц в тенге; null — отменить внесённую сумму',
  })
  @Nullable()
  @IsMoney()
  amount!: string | null;
}

class FactVersionResponse {
  @ApiProperty() versionNo!: number;
  @ApiProperty() reason!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty() createdAt!: string;
}
export class CommissionFactsVersionResponse extends FactVersionResponse {
  @ApiProperty({ type: String, nullable: true }) clientPaidOn!: string | null;
  @ApiProperty({ type: String, nullable: true }) baseAmount!: string | null;
}
export class CommissionFactsResponse {
  @ApiProperty() projectPeriodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() startsOn!: string;
  @ApiProperty() endsOn!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма договора в тенге: подсказка, а не база комиссии',
  })
  contractAmount!: string | null;
  @ApiProperty({ type: CommissionFactsVersionResponse, nullable: true })
  current!: CommissionFactsVersionResponse | null;
  @ApiProperty({ type: [CommissionFactsVersionResponse] })
  versions!: CommissionFactsVersionResponse[];
}
export class SalaryAmountVersionResponse extends FactVersionResponse {
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
}
export class SalaryAmountResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty({ type: SalaryAmountVersionResponse, nullable: true })
  current!: SalaryAmountVersionResponse | null;
  @ApiProperty({ type: [SalaryAmountVersionResponse] })
  versions!: SalaryAmountVersionResponse[];
}
