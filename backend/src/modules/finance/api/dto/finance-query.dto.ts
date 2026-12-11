import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
} from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes, type EnumCode } from '../../../directory';
import type {
  AccrualFilter,
  FinanceFilter,
  ParametersFilter,
} from '../../application/finance-query';
import type { AccrualComparisonFilter } from '../../application/accrual-reports';
export class AccrualFilterDto implements AccrualFilter {
  @ApiPropertyOptional() @Omittable() @IsUUID() employeeId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
  @ApiPropertyOptional({ description: 'Договорный период проекта' })
  @Omittable()
  @IsUUID()
  projectPeriodId?: string;
  @ApiPropertyOptional({ description: 'Направление проекта строки' })
  @Omittable()
  @IsUUID()
  directionId?: string;
  @ApiPropertyOptional()
  @Omittable()
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  accrualMonth?: string;
  @ApiPropertyOptional({ enum: enumCodes('accrualKind') })
  @Omittable()
  @IsIn(enumCodes('accrualKind'))
  kind?: EnumCode<'accrualKind'>;
  @ApiPropertyOptional({ enum: enumCodes('accrualStatus') })
  @Omittable()
  @IsIn(enumCodes('accrualStatus'))
  status?: EnumCode<'accrualStatus'>;
  @ApiPropertyOptional({ description: 'ФИО сотрудника или название проекта' })
  @Omittable()
  @Text(200)
  q?: string;
}
export class AccrualQueryDto
  extends IntersectionType(PageQueryDto, AccrualFilterDto)
  implements FinanceFilter {}
export class ParametersQueryDto
  extends PageQueryDto
  implements ParametersFilter
{
  @ApiPropertyOptional({ enum: enumCodes('financialParameterStatus') })
  @Omittable()
  @IsIn(enumCodes('financialParameterStatus'))
  status?: EnumCode<'financialParameterStatus'>;
  @ApiPropertyOptional({ example: '2026-12-01' })
  @Omittable()
  @IsBusinessDate()
  asOf?: string;
}
export class AccrualComparisonQueryDto
  extends OmitType(AccrualFilterDto, ['accrualMonth'] as const)
  implements AccrualComparisonFilter
{
  @ApiProperty({ example: '2026-11-01', description: 'Месяц' })
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  month!: string;
  @ApiProperty({
    example: '2026-10-01',
    description: 'С каким месяцем сравнить',
  })
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  baseMonth!: string;
}
