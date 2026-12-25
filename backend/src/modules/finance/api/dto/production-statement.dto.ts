import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsUUID, Matches, Min } from 'class-validator';
import { Nullable } from '../../../../platform/http/nullable.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { QueryBoolean } from '../../../../platform/http/query-boolean.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { IdempotencyKey } from '../../../../platform/idempotency';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { type EnumCode, enumCodes } from '../../../directory';
import type { StatementFormRequest } from '../../application/payroll-statement/payroll-statements.service';
import {
  CHANGE_BASES,
  type ChangeBase,
  type VersionQuery,
} from '../../application/payroll-statement/statement-lines-query';
import type { StatementMoveRequest } from '../../application/payroll-statement/statement-moves.service';
import type { StatementFilter } from '../../application/payroll-statement/statement-registry';
import {
  RECIPIENT_TYPES,
  type RecipientType,
} from '../../application/production-payroll/payroll-registry';

export class ProductionStatementFormDto implements StatementFormRequest {
  @ApiProperty({ format: 'uuid' }) @IsUUID() directionId!: string;
  @ApiProperty({ example: '2027-01-01', description: 'Первое число месяца' })
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
  @ApiProperty({
    format: 'uuid',
    description:
      'Версия расчёта 3.2 на экране. Если действует уже другая — 409 PAYROLL_RUN_OUTDATED',
  })
  @IsUUID()
  runId!: string;
  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    description:
      'Версия ведомости на экране; null — ведомости ещё нет. Другая — 409 CONCURRENT_MODIFICATION',
  })
  @Nullable()
  @IsInt()
  @Min(1)
  expectedRevision!: number | null;
  @IdempotencyKey() idempotencyKey!: string;
}

export class ProductionStatementMoveDto implements StatementMoveRequest {
  @ApiProperty({
    minimum: 1,
    description:
      'Поле `version` ведомости на экране. Её успели изменить — 409 CONCURRENT_MODIFICATION',
  })
  @IsInt()
  @Min(1)
  version!: number;
  @IdempotencyKey() idempotencyKey!: string;
}
export class ProductionStatementReturnDto extends ProductionStatementMoveDto {
  @ApiProperty({ description: 'Что исправить: остаётся в истории' })
  @Text(1000)
  comment!: string;
}

export class ProductionStatementVersionQueryDto implements VersionQuery {
  @ApiPropertyOptional({
    minimum: 1,
    description: 'Версия ведомости; по умолчанию — действующая',
  })
  @Omittable()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  revision?: number;
}
export class ProductionStatementFilterDto
  extends ProductionStatementVersionQueryDto
  implements StatementFilter
{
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
  @ApiPropertyOptional({ enum: enumCodes('payrollStatementSection') })
  @Omittable()
  @IsIn(enumCodes('payrollStatementSection'))
  section?: EnumCode<'payrollStatementSection'>;
  @ApiPropertyOptional({
    description: 'true — только то, что не даёт утвердить ведомость',
  })
  @Omittable()
  @QueryBoolean()
  issues?: boolean;
}
export class ProductionStatementRowsQueryDto extends IntersectionType(
  PageQueryDto,
  ProductionStatementFilterDto,
) {}
export class ProductionStatementChangesQueryDto extends IntersectionType(
  PageQueryDto,
  ProductionStatementVersionQueryDto,
) {
  @ApiProperty({
    enum: CHANGE_BASES,
    description:
      'PREVIOUS — с прежней версией; RUN — с действующим расчётом: что даст «Обновить»',
  })
  @IsIn(CHANGE_BASES)
  against!: ChangeBase;
}
