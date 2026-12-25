import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { type EnumCode, enumCodes } from '../../../directory';
import type { CarryoversQuery } from '../../application/payroll-statement/statement-carryovers-query';
import {
  CARRYOVER_STATES,
  type CarryoverState,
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
