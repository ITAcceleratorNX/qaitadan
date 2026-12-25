import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { IsMoney } from '../../../../platform/money/is-money.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { type EnumCode, enumCodes } from '../../../directory';
import type { CarryoversQuery } from '../../application/payroll-statement/statement-carryovers-query';
import type {
  LinkCorrectionRequest,
  NewCorrectionRequest,
} from '../../application/payroll-statement/statement-corrections.service';
import {
  CARRYOVER_STATES,
  type CarryoverState,
  DISCREPANCY_REASONS,
  type DiscrepancyReason,
} from '../../domain/payroll-statement';
import {
  PayrollLineProjectResponse,
  PayrollLineRecipientResponse,
} from './production-payroll-line.dto';

export class ProductionStatementRemaindersQueryDto
  extends PageQueryDto
  implements CarryoversQuery
{
  @ApiPropertyOptional({ enum: CARRYOVER_STATES })
  @Omittable()
  @IsIn(CARRYOVER_STATES)
  state?: CarryoverState;
}

class ProductionStatementRemainderTargetResponse {
  @ApiProperty() statementId!: string;
  @ApiProperty({ enum: enumCodes('payrollStatementStatus') })
  status!: EnumCode<'payrollStatementStatus'>;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма части в этой ведомости; null — части в ней нет',
  })
  amount!: string | null;
}
export class ProductionStatementRemainderResponse {
  @ApiProperty() key!: string;
  @ApiProperty({ type: PayrollLineRecipientResponse })
  recipient!: PayrollLineRecipientResponse;
  @ApiProperty({ type: PayrollLineProjectResponse, nullable: true })
  project!: PayrollLineProjectResponse | null;
  @ApiProperty({ example: '2027-01-01' }) targetMonth!: string;
  @ApiProperty() amount!: string;
  @ApiProperty({
    description: 'false — сумма зависит от процента, её считает целевой месяц',
  })
  isAmountFixed!: boolean;
  @ApiProperty({
    enum: CARRYOVER_STATES,
    description:
      'RECORDED — передан; NEW — передаст закрытие; COUNTED — утверждённый целевой месяц учёл верно; MISMATCH — в нём другая сумма, закрытие остановится',
  })
  state!: CarryoverState;
  @ApiProperty({
    type: ProductionStatementRemainderTargetResponse,
    nullable: true,
    description: 'Ведомость целевого месяца; null — её ещё нет',
  })
  target!: ProductionStatementRemainderTargetResponse | null;
  @ApiProperty({
    description: 'На какую сумму нужна поправка; ноль — не нужна',
  })
  difference!: string;
}

class ProductionStatementCorrectionCandidateResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() reason!: string;
}
export class ProductionStatementDiscrepancyResponse {
  @ApiProperty() key!: string;
  @ApiProperty({ enum: enumCodes('accrualKind') })
  kind!: EnumCode<'accrualKind'>;
  @ApiProperty({
    enum: DISCREPANCY_REASONS,
    description:
      'AMOUNT_CHANGED — сумма изменилась; NO_BASIS — основания больше нет; MONTH_LOCKED — основание появилось после утверждения; CARRYOVER — следующий месяц утверждён с другой суммой остатка',
  })
  reason!: DiscrepancyReason;
  @ApiProperty({ example: '2026-12-01' }) workMonth!: string;
  @ApiProperty({ type: PayrollLineRecipientResponse })
  recipient!: PayrollLineRecipientResponse;
  @ApiProperty({ type: PayrollLineProjectResponse, nullable: true })
  project!: PayrollLineProjectResponse | null;
  @ApiProperty({
    description: 'Утверждено вместе с частями, переданными в следующие месяцы',
  })
  approved!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'По новым данным; null — данных не хватает',
  })
  calculated!: string | null;
  @ApiProperty({ description: 'Уже исправлено поправками' }) corrected!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Осталось исправить; null — пока не посчитать',
  })
  difference!: string | null;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), isArray: true })
  gaps!: EnumCode<'accrualBlocker'>[];
  @ApiProperty() canCorrect!: boolean;
  @ApiProperty({
    example: '2027-01-01',
    description: 'Ближайший открытый месяц для поправки',
  })
  correctionMonth!: string;
  @ApiProperty({
    type: [ProductionStatementCorrectionCandidateResponse],
    description:
      'Уже оформленные поправки с той же суммой, которые ещё ничего не закрыли',
  })
  candidates!: ProductionStatementCorrectionCandidateResponse[];
}

class ProductionStatementDifferenceDto {
  @ApiProperty({ maxLength: 300, description: 'Ключ строки из списка' })
  @Text(300)
  lineKey!: string;
  @ApiProperty({
    example: '-5000.00',
    description:
      'Разница на экране. Если она уже другая — 409 PAYROLL_CORRECTION_CHANGED',
  })
  @IsMoney({ allowNegative: true })
  amount!: string;
  @IdempotencyKey() idempotencyKey!: string;
}
export class ProductionStatementCorrectionDto
  extends ProductionStatementDifferenceDto
  implements NewCorrectionRequest
{
  @ApiProperty({
    example: '2027-01-01',
    description: 'Открытый месяц после месяца расхождения, первое число',
  })
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
  @ApiProperty({ maxLength: 500 }) @Text(500) reason!: string;
}
export class ProductionStatementCorrectionLinkDto
  extends ProductionStatementDifferenceDto
  implements LinkCorrectionRequest
{
  @ApiProperty({ format: 'uuid' }) @IsUUID() adjustmentId!: string;
}
export class ProductionStatementCorrectionResponse {
  @ApiProperty({ format: 'uuid' }) adjustmentId!: string;
}
