import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Omittable } from '../http/omittable.decorator';
import { Trim } from '../http/trim.decorator';

/** Как CHECK в БД: латиница, цифры и подчёркивание. */
const CODE = /^[A-Z][A-Z0-9_]*$/;
const MAX_CODE_LENGTH = 50;
const MAX_SORT_ORDER = 10_000;
export const MAX_NAME_LENGTH = 100;

export class CreateReferenceDto {
  @ApiProperty({
    example: 'CAROUSEL',
    description: 'Латинские буквы, цифры и _. Потом изменить нельзя',
  })
  @IsString()
  @MaxLength(MAX_CODE_LENGTH)
  @Matches(CODE)
  code!: string;

  @ApiProperty({ example: 'Карусель' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_NAME_LENGTH)
  name!: string;

  @ApiPropertyOptional({
    example: 80,
    default: 1000,
    description: 'Порядок в списках. По умолчанию — в конце',
  })
  @Omittable()
  @IsInt()
  @Min(0)
  @Max(MAX_SORT_ORDER)
  sortOrder?: number;
}

/** Код не меняется; null недопустим ни в одном поле. */
export class UpdateReferenceDto extends PartialType(
  OmitType(CreateReferenceDto, ['code']),
  { skipNullProperties: false },
) {}
