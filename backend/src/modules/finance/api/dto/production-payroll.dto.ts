import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Matches, Min, ValidateIf } from 'class-validator';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import { REFRESH_STATES } from '../../application/adwave-payroll-refresh-query';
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

export class PayrollDirectionQueryDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
}

export class ProductionPayrollChangeResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: enumCodes('payrollChangeSource') })
  source!: EnumCode<'payrollChangeSource'>;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) projectName!: string | null;
  @ApiProperty({ type: String, nullable: true }) employeeId!: string | null;
  @ApiProperty({ type: String, nullable: true }) employeeName!: string | null;
  @ApiProperty() actorName!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Когда правку учёл расчёт; null — ещё ждёт',
  })
  handledAt!: string | null;
}

export class PayrollMonthStateResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty({
    enum: REFRESH_STATES,
    description:
      'NOT_CALCULATED — расчёта нет; CURRENT — актуален; UPDATING — правки ждут пересчёта; FAILED — обновить не удалось, показан прежний результат; LOCKED — месяц подтверждён или его ведомость утверждена',
  })
  state!: (typeof REFRESH_STATES)[number];
  @ApiProperty({ enum: enumCodes('accrualPeriodStatus') })
  periodStatus!: EnumCode<'accrualPeriodStatus'>;
  @ApiProperty({
    enum: enumCodes('payrollStatementStatus'),
    nullable: true,
    description: 'Ведомость месяца; null — её ещё нет',
  })
  statementStatus!: EnumCode<'payrollStatementStatus'> | null;
  @ApiProperty({
    description:
      'false — месяц подтверждён или его ведомость утверждена: суммы не пересчитываются',
  })
  isMonthOpen!: boolean;
  @ApiProperty({ type: ProductionPayrollRunResponse, nullable: true })
  run!: ProductionPayrollRunResponse | null;
  @ApiProperty({ description: 'Правок, которых ещё нет в расчёте' })
  pendingChanges!: number;
  @ApiProperty({ type: String, nullable: true }) errorCode!: string | null;
  @ApiProperty({ type: String, nullable: true }) nextAttemptAt!: string | null;
  @ApiProperty() canCalculate!: boolean;
  @ApiProperty() canAdjust!: boolean;
  @ApiProperty({
    type: [ProductionPayrollChangeResponse],
    description:
      'Последние правки источников; без права на основания список пуст',
  })
  changes!: ProductionPayrollChangeResponse[];
}
