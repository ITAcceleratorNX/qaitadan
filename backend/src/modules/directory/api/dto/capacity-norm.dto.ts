import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { PageQueryDto } from '../../../../platform/http/page';
import { IsPositiveDecimal } from '../../../../platform/money/is-positive-decimal.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type {
  CapacityNormFilter,
  NewCapacityNorm,
} from '../../application/capacity-norms.service';
import { type EnumCode, enumCodes } from '../../domain/enum-labels';
import { VOLUME } from './catalog.dto';

const METRICS = enumCodes('capacityMetric');

export class CreateCapacityNormDto implements NewCapacityNorm {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Роль в проекте. Нужна она, сотрудник или оба',
  })
  @IsOptional()
  @IsUUID()
  projectRoleId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Сотрудник: личный норматив важнее норматива роли',
  })
  @IsOptional()
  @IsUUID()
  employeeId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Направление; null — во всех',
  })
  @IsOptional()
  @IsUUID()
  directionId?: string | null;

  @ApiProperty({ enum: METRICS, example: 'UNITS_PER_MONTH' })
  @IsIn(METRICS)
  metric!: EnumCode<'capacityMetric'>;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Единица работ, только для UNITS_PER_MONTH',
  })
  @IsOptional()
  @IsUUID()
  workUnitId?: string | null;

  @ApiProperty({
    example: '30',
    description: 'Число строкой. Для MAX_ACTIVE_PROJECTS — целое',
  })
  @IsPositiveDecimal(VOLUME)
  value!: string;

  @ApiProperty({
    example: '2026-12-01',
    description: 'Прежний такой же норматив закончится накануне',
  })
  @IsBusinessDate()
  validFrom!: string;
}

export class CapacityNormQueryDto
  extends PageQueryDto
  implements CapacityNormFilter
{
  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  projectRoleId?: string;

  @ApiPropertyOptional()
  @Omittable()
  @IsUUID()
  employeeId?: string;

  @ApiPropertyOptional({
    example: '2026-12-01',
    description: 'Только нормативы, которые действуют в этот день',
  })
  @Omittable()
  @IsBusinessDate()
  date?: string;
}
