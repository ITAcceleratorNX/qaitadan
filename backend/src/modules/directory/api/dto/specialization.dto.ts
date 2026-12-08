import {
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { StatusPageQueryDto } from '../../../../platform/http/page';
import { CreateReferenceDto } from '../../../../platform/reference-data';

export const MAX_SPECIALIZATION_LENGTH = 100;

class SpecializationDirectionsDto {
  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', format: 'uuid' },
    description: 'Пустой список — общая специализация.',
  })
  @Omittable()
  @IsArray()
  @ArrayUnique()
  @IsUUID('4', { each: true })
  directionIds?: string[];
}

export class CreateSpecializationDto extends IntersectionType(
  OmitType(CreateReferenceDto, ['sortOrder']),
  SpecializationDirectionsDto,
) {}

export class UpdateSpecializationDto extends PartialType(
  OmitType(CreateSpecializationDto, ['code']),
  { skipNullProperties: false },
) {}

export class SpecializationQueryDto extends StatusPageQueryDto {
  @ApiPropertyOptional({
    type: 'string',
    format: 'uuid',
    description: 'Показывает специализации этого направления и общие.',
  })
  @Omittable()
  @IsUUID('4')
  directionId?: string;
}
