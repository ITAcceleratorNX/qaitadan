import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes, type EnumCode } from '../../../directory';
import type {
  AccrualFilter,
  FinanceFilter,
  ParametersFilter,
} from '../../application/finance-query';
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
