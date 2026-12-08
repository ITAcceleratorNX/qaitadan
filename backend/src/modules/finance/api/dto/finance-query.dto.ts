import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsUUID, Matches } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import { enumCodes, type EnumCode } from '../../../directory';
import type {
  FinanceFilter,
  ParametersFilter,
} from '../../application/finance-query';
export class AccrualQueryDto extends PageQueryDto implements FinanceFilter {
  @ApiPropertyOptional() @Omittable() @IsUUID() employeeId?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() projectId?: string;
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
