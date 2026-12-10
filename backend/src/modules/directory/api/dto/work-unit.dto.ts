import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import {
  CreateReferenceDto,
  ReferenceResponse,
  UpdateReferenceDto,
} from '../../../../platform/reference-data';

class WorkUnitPrecisionDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    maximum: 3,
    default: 3,
    description: 'Разрядность объёма. 0 — целые количества, 1–3 — дробные.',
  })
  @Omittable()
  @IsInt()
  @Min(0)
  @Max(3)
  quantityPrecision?: number;

  @ApiPropertyOptional({
    default: false,
    description:
      'При сдаче задачи нужна длительность каждой штуки в секундах, например ролика.',
  })
  @Omittable()
  @IsBoolean()
  tracksDuration?: boolean;
}

export class CreateWorkUnitDto extends IntersectionType(
  CreateReferenceDto,
  WorkUnitPrecisionDto,
) {}

export class UpdateWorkUnitDto extends IntersectionType(
  UpdateReferenceDto,
  WorkUnitPrecisionDto,
) {}

export class WorkUnitResponse extends ReferenceResponse {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 3 })
  quantityPrecision!: number;

  @ApiProperty() tracksDuration!: boolean;

  @ApiProperty({ enum: ['INTEGER', 'DECIMAL'] })
  quantityType!: 'INTEGER' | 'DECIMAL';
}
