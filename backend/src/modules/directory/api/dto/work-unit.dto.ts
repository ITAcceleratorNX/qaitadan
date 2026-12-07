import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
} from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';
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

  @ApiProperty({ enum: ['INTEGER', 'DECIMAL'] })
  quantityType!: 'INTEGER' | 'DECIMAL';
}
