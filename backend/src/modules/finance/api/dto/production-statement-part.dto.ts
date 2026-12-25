import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import {
  PART_CONFIRMATIONS,
  type PartConfirmation,
  type PartFilter,
  type StatementPart,
} from '../../application/payroll-statement/statement-parts';

export class ProductionStatementPartsQueryDto
  extends PageQueryDto
  implements PartFilter
{
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @Omittable()
  @IsUUID()
  projectId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @Omittable()
  @IsUUID()
  projectPeriodId?: string;
  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Месяц работы, первое число',
  })
  @Omittable()
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  workMonth?: string;
  @ApiPropertyOptional({ enum: PART_CONFIRMATIONS })
  @Omittable()
  @IsIn(PART_CONFIRMATIONS)
  confirmation?: PartConfirmation;
}

export class ProductionStatementPartResponse implements StatementPart {
  @ApiProperty({
    description: 'ID основания: один и тот же в расчёте, ведомости и переносе',
  })
  key!: string;
  @ApiProperty() statementId!: string;
  @ApiProperty({ example: '2026-11-01' }) statementMonth!: string;
  @ApiProperty({ enum: enumCodes('payrollStatementStatus') })
  statementStatus!: EnumCode<'payrollStatementStatus'>;
  @ApiProperty({ description: 'Версия ведомости' }) revision!: number;
  @ApiProperty({ enum: enumCodes('accrualKind') })
  kind!: EnumCode<'accrualKind'>;
  @ApiProperty() employeeId!: string;
  @ApiProperty({ description: 'Внешний исполнитель' }) isPartner!: boolean;
  @ApiProperty({ type: String, nullable: true }) projectId!: string | null;
  @ApiProperty({ type: String, nullable: true })
  projectPeriodId!: string | null;
  @ApiProperty({ type: String, nullable: true }) assignmentId!: string | null;
  @ApiProperty({
    example: '2026-12-01',
    description: 'Месяц, за который начислено: по нему группируют расход',
  })
  workMonth!: string;
  @ApiProperty({ description: 'В тенге, со знаком' }) amount!: string;
  @ApiProperty({
    enum: PART_CONFIRMATIONS,
    description:
      'CONFIRMED — выплата утверждённой ведомости; FIXED — будущая часть с закреплённой суммой; PRELIMINARY — ещё может измениться',
  })
  confirmation!: PartConfirmation;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Начисление; null — будущая часть, его создаст её месяц',
  })
  accrualId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) accrualVersion!: number | null;
  @ApiProperty({
    type: String,
    nullable: true,
    example: '2026-11-01',
    description: 'Какой месяц передал часть; это тот же расход, а не ещё один',
  })
  carriedFrom!: string | null;
}
