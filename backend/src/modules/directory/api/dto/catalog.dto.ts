import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { StatusPageQueryDto } from '../../../../platform/http/page';
import { NullableText, Text } from '../../../../platform/http/text.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type { CatalogFields, CatalogFilter } from '../../application/catalog';

export const MAX_CATALOG_NAME_LENGTH = 200;
export const MAX_WORK_SCOPE_LENGTH = 500;
const MAX_DESCRIPTION_LENGTH = 2000;

/** Как колонки numeric(12,3) и numeric(10,2). */
export const VOLUME = { integer: 9, fraction: 3 } as const;
export const QUANTITY = { integer: 8, fraction: 2 } as const;

/** Общие поля услуги и пакета. */
export class CatalogFieldsDto implements CatalogFields {
  @ApiProperty({ example: 'SMM-ведение' })
  @Text(MAX_CATALOG_NAME_LENGTH)
  name!: string;

  @ApiPropertyOptional({ type: String, nullable: true })
  @NullableText(MAX_DESCRIPTION_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Направление; null — подходит всем',
  })
  @IsOptional()
  @IsUUID()
  directionId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Ответственный сотрудник',
  })
  @IsOptional()
  @IsUUID()
  responsibleEmployeeId?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2026-01-01',
    description: 'Первый день действия',
  })
  @IsOptional()
  @IsBusinessDate()
  validFrom?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '2026-12-31',
    description: 'Последний день действия',
  })
  @IsOptional()
  @IsBusinessDate()
  validTo?: string | null;
}

export class CatalogQueryDto
  extends StatusPageQueryDto
  implements CatalogFilter
{
  @ApiPropertyOptional({
    description: 'Записи этого направления и общие для всех',
  })
  @Omittable()
  @IsUUID()
  directionId?: string;
}

export class CatalogPriceQueryDto extends StatusPageQueryDto {
  @ApiPropertyOptional({ type: String, format: 'date' })
  @Omittable()
  @IsBusinessDate()
  date?: string;
}
