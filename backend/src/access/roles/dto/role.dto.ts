import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  PartialType,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Text } from '../../../platform/http/text.decorator';
import { VersionDto } from '../../../platform/http/version.dto';
import type { ResourceGrant } from '../../policy/access-catalog';
import { SCOPES, type Scope } from '../../policy/permissions';
import {
  DIRECTION_MODES,
  type DirectionMode,
} from '../../policy/role-definition';
import type {
  ReasonInput,
  RoleInput,
  RoleUpdateInput,
} from '../role-settings.service';

/** Как колонки roles.name, roles.description и role_grants. */
const MAX_NAME_LENGTH = 100;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_CODE_LENGTH = 50;
const MIN_REASON_LENGTH = 5;
const MAX_REASON_LENGTH = 500;
/** С запасом: в каталоге около 60 ресурсов, у каждого не больше шести областей. */
const MAX_GRANTS = 300;
const MAX_DIRECTIONS = 50;

export class ResourceGrantDto implements ResourceGrant {
  @ApiProperty({
    example: 'deals',
    description: 'Код ресурса из GET /access-catalog',
  })
  @IsString()
  @MaxLength(MAX_CODE_LENGTH)
  @Matches(/^[a-z][a-z0-9_]*$/)
  resource!: string;

  @ApiProperty({ example: 'READ', description: 'Код уровня этого ресурса' })
  @IsString()
  @MaxLength(MAX_CODE_LENGTH)
  @Matches(/^[A-Z][A-Z0-9_]*$/)
  level!: string;

  @ApiProperty({
    enum: SCOPES,
    enumName: 'Scope',
    description: 'Одна из областей этого уровня (scopes в GET /access-catalog)',
  })
  @IsIn(SCOPES)
  scope!: Scope;
}

export class RoleFieldsDto implements RoleInput {
  @ApiProperty({ example: 'Таргетолог Adwave' })
  @Text(MAX_NAME_LENGTH)
  name!: string;

  @ApiProperty({ example: 'Ведёт рекламу проектов направления Adwave' })
  @Text(MAX_DESCRIPTION_LENGTH)
  description!: string;

  @ApiProperty({
    enum: DIRECTION_MODES,
    enumName: 'RoleDirectionMode',
    description:
      'ALL — во всех направлениях; FIXED — в directionIds; ON_ASSIGNMENT — направления выбирают при выдаче',
  })
  @IsIn(DIRECTION_MODES)
  directionMode!: DirectionMode;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    nullable: true,
    description:
      'Только при directionMode = FIXED, и тогда хотя бы одно: GET /references/directions',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_DIRECTIONS)
  @IsUUID(undefined, { each: true })
  directionIds?: string[] | null;

  @ApiProperty({
    type: [ResourceGrantDto],
    description:
      'Все права роли. Ресурс в одной области — один раз; пустой список — роль без прав',
  })
  @IsArray()
  @ArrayMaxSize(MAX_GRANTS)
  // Элемент может оказаться null: тогда ошибку вернёт проверка ниже
  @ArrayUnique(
    (grant?: ResourceGrantDto | null) =>
      grant && `${grant.resource}:${grant.scope}`,
  )
  @ValidateNested({ each: true })
  @Type(() => ResourceGrantDto)
  grants!: ResourceGrantDto[];
}

export class RoleReasonDto implements ReasonInput {
  @ApiProperty({
    example: 'Согласовано с ПМ 05.12.2026: таргетологу Adwave нужны задачи',
    description:
      'Основание для журнала. Не указывайте здесь персональные данные: запись останется',
  })
  @Text(MAX_REASON_LENGTH)
  @MinLength(MIN_REASON_LENGTH)
  reason!: string;
}

export class CreateRoleDto extends IntersectionType(
  RoleFieldsDto,
  RoleReasonDto,
) {}

/** Изменения для предпросмотра: не указанные поля остаются прежними. */
export class RoleChangesDto extends PartialType(RoleFieldsDto, {
  skipNullProperties: false,
}) {}

export class UpdateRoleDto
  extends IntersectionType(RoleChangesDto, RoleReasonDto, VersionDto)
  implements RoleUpdateInput {}
