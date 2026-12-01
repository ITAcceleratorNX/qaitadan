import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { StatusListQueryDto } from './list-query.dto';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
/** Запас, чтобы смещение не переполнило integer. */
const MAX_PAGE = 1_000_000;

/** Номер страницы с единицы и её размер (§11.8 плана). */
export interface PageRequest {
  readonly page: number;
  readonly limit: number;
}

export interface Page<T> {
  readonly items: T[];
  readonly meta: PageRequest & { readonly total: number };
}

export class PageQueryDto implements PageRequest {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_PAGE)
  page: number = 1;

  @ApiPropertyOptional({
    default: DEFAULT_LIMIT,
    minimum: 1,
    maximum: MAX_LIMIT,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_LIMIT)
  limit: number = DEFAULT_LIMIT;
}

/** Страница справочника с поиском q и фильтром по архиву. */
export class StatusPageQueryDto extends IntersectionType(
  StatusListQueryDto,
  PageQueryDto,
) {}

/** skip и take для запроса Prisma. */
export function pageWindow({ page, limit }: PageRequest): {
  skip: number;
  take: number;
} {
  return { skip: (page - 1) * limit, take: limit };
}

export function toPage<T>(
  items: T[],
  total: number,
  { page, limit }: PageRequest,
): Page<T> {
  return { items, meta: { total, page, limit } };
}

/** Поиск по части строки без учёта регистра; undefined — искать нечего. */
export function searchFilter(q: string | undefined) {
  const text = q?.trim();
  return text ? ({ contains: text, mode: 'insensitive' } as const) : undefined;
}

/** Фильтр по архиву: undefined — показать все записи. */
export function activeFilter(
  status: StatusListQueryDto['status'],
): boolean | undefined {
  if (status === 'all') return undefined;
  return status !== 'archived';
}
