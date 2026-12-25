import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Matches, Min, ValidateIf } from 'class-validator';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import type { PayrollRunRequest } from '../../application/production-payroll/payroll-runs.service';

const FIRST_DAY = /^\d{4}-\d{2}-01$/;

export class PayrollRunRequestDto implements PayrollRunRequest {
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @ApiProperty({ example: '2027-01-01', description: 'Первое число месяца' })
  @IsBusinessDate()
  @Matches(FIRST_DAY)
  month!: string;
  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    description:
      'Номер версии, которую видит пользователь; null — месяц ещё не считали. Другая действующая версия — 409 PAYROLL_RUN_OUTDATED',
  })
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  @Min(1)
  expectedVersion!: number | null;
  @IdempotencyKey() idempotencyKey!: string;
}

export class ProductionPayrollRunResponse {
  @ApiProperty() id!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty() versionNo!: number;
  @ApiProperty({
    enum: enumCodes('payrollRunStatus'),
    description: 'SUPERSEDED — версию заменил более новый расчёт',
  })
  status!: EnumCode<'payrollRunStatus'>;
  @ApiProperty({ enum: enumCodes('payrollRunTrigger') })
  trigger!: EnumCode<'payrollRunTrigger'>;
  @ApiProperty() formulaVersion!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Версия правил зарплаты; null — начальные правила',
  })
  rulesVersionId!: string | null;
  @ApiProperty({ description: 'Получателей в расчёте' })
  recipientCount!: number;
  @ApiProperty({ description: 'Строк «Требует уточнения»' })
  issueCount!: number;
  @ApiProperty({ description: 'Строк «Ожидает события»' })
  awaitingCount!: number;
  @ApiProperty() actorName!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({ description: 'Последняя успешная проверка результата' })
  refreshedAt!: string;
  @ApiProperty({ type: String, nullable: true }) supersededAt!: string | null;
}
