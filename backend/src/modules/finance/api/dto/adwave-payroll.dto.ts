import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { PageQueryDto } from '../../../../platform/http/page';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type {
  AdjustmentFields,
  OpeningBalanceFields,
} from '../../application/adwave-pay-adjustments.service';
import type { RunRequest } from '../../application/adwave-payroll.service';

const MONEY = /^-?\d{1,12}(\.\d{1,2})?$/;

export class PayrollMonthQueryDto {
  @ApiProperty({ format: 'date', description: 'Любой день месяца' })
  @IsBusinessDate()
  month!: string;
  @ApiPropertyOptional({
    format: 'date',
    description: 'Дата расчёта; по умолчанию — сегодня',
  })
  @IsOptional()
  @IsBusinessDate()
  calculatedOn?: string;
  @ApiPropertyOptional({
    description: 'Направление AdWave; по умолчанию — единственное',
  })
  @IsOptional()
  @IsUUID()
  directionId?: string;
}

export class PayrollRefreshQueryDto {
  @ApiProperty({ format: 'date', description: 'Любой день месяца' })
  @IsBusinessDate()
  month!: string;
  @ApiPropertyOptional({
    description: 'Направление AdWave; по умолчанию — единственное',
  })
  @IsOptional()
  @IsUUID()
  directionId?: string;
}

export class PayRulesDto {
  @ApiPropertyOptional({ enum: ['WEEKDAYS', 'PRODUCTION'] })
  @IsOptional()
  @IsIn(['WEEKDAYS', 'PRODUCTION'])
  calendar?: 'WEEKDAYS' | 'PRODUCTION';
  @ApiPropertyOptional({
    description: 'Качество тимлида 100 % без явного решения',
  })
  @IsOptional()
  @IsBoolean()
  teamLeadAutoQuality?: boolean;
  @ApiPropertyOptional({
    description: 'При уходе по вине команды фикса и бонус периода сохраняются',
  })
  @IsOptional()
  @IsBoolean()
  ourFaultKeepsFixed?: boolean;
}

export class PayrollRunDto implements RunRequest {
  @ApiProperty({ format: 'date' }) @IsBusinessDate() month!: string;
  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsBusinessDate()
  calculatedOn?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() directionId?: string;
  @ApiPropertyOptional({ type: PayRulesDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => PayRulesDto)
  rules?: PayRulesDto;
  @ApiProperty({
    description: 'Ключ повтора: тот же ключ не создаёт второй запуск',
  })
  @Text(100)
  idempotencyKey!: string;
  @ApiPropertyOptional({
    description:
      'version действующего черновика при пересчёте; без черновика не указывается',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class PayrollEmployeesQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() employeeId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectId?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() projectRoleId?: string;
  @ApiPropertyOptional({ description: 'Только строки с пропусками' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  incomplete?: boolean;
}

export class AdwaveAdjustmentDto implements AdjustmentFields {
  @ApiPropertyOptional() @IsOptional() @IsUUID() directionId?: string;
  @ApiProperty() @IsUUID() employeeId!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  projectId?: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  @IsOptional()
  @IsUUID()
  projectRoleId?: string | null;
  @ApiProperty({
    format: 'date',
    description: 'Месяц, в котором учитывается сумма',
  })
  @IsBusinessDate()
  targetMonth!: string;
  @ApiProperty({ enum: ['ADJUSTMENT', 'PENALTY'] })
  @IsIn(['ADJUSTMENT', 'PENALTY'])
  kind!: 'ADJUSTMENT' | 'PENALTY';
  @ApiProperty({
    description:
      'Поправка — со знаком; штраф — положительное число, вычитается один раз',
  })
  @IsString()
  @Matches(MONEY)
  amount!: string;
  @ApiProperty() @Text(1000) reason!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Перенос: сумма списывается у employeeId и начисляется получателю',
  })
  @IsOptional()
  @IsUUID()
  transferToEmployeeId?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Позднее исправление: утверждённая или закрытая ведомость, к строке которой относится поправка',
  })
  @IsOptional()
  @IsUUID()
  sourceStatementId?: string | null;
}

export class AdwaveOpeningBalanceDto implements OpeningBalanceFields {
  @ApiPropertyOptional() @IsOptional() @IsUUID() directionId?: string;
  @ApiProperty() @IsUUID() employeeId!: string;
  @ApiProperty({ format: 'date' }) @IsBusinessDate() month!: string;
  @ApiProperty({ description: '0 — подтверждённый ноль' })
  @IsString()
  @Matches(MONEY)
  amount!: string;
  @ApiProperty({ description: 'Источник: файл и строка прежней ведомости' })
  @Text(500)
  source!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(1000)
  comment?: string | null;
  @ApiProperty({ description: 'version из ответа; 0 — остатка ещё нет' })
  @IsInt()
  @Min(0)
  version!: number;
}
