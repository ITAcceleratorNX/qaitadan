import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsUUID, Matches, Max, Min } from 'class-validator';
import { Text } from '../../../../platform/http/text.decorator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type { FinancialParameterFields } from '../../application/financial-parameters.service';

const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const TAX = /^(0(\.\d{1,6})?|1(\.0{1,6})?)$/;

export class FinancialParametersInputDto implements FinancialParameterFields {
  @ApiProperty({ maxLength: 200 }) @Text(200) name!: string;
  @ApiProperty({ example: '2026-12-01' })
  @IsBusinessDate()
  effectiveFrom!: string;
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  plannedProjectsCount!: number;
  @ApiProperty({ example: '2560000.00' })
  @Matches(MONEY)
  avgAgencyCheck!: string;
  @ApiProperty({ example: '0.03' }) @Matches(TAX) taxRate!: string;
  @ApiProperty({ example: '4400000.00' })
  @Matches(MONEY)
  monthlyAdminExpenses!: string;
  @ApiProperty({ maxLength: 1000 }) @Text(1000) reason!: string;
}

export class UpdateFinancialParametersDto extends FinancialParametersInputDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  version!: number;
}

export class FinancialParametersReasonDto {
  @ApiProperty({ maxLength: 1000 }) @Text(1000) reason!: string;
}

export class FinancialParametersQueryDto extends PageQueryDto {
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional({ example: '2026-12-01' })
  @Omittable()
  @IsBusinessDate()
  asOf?: string;
}

export class FinancialParametersDateDto {
  @ApiProperty({ example: '2026-12-01' }) @IsBusinessDate() date!: string;
}
