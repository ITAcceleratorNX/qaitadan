import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MAX_ROLE_CODE_LENGTH, ROLE_CODE } from '../../policy/role-definition';

/** С запасом: у пользователя обычно одна-две роли. */
const MAX_ROLES = 20;
const MAX_DIRECTIONS = 50;

export class RoleAssignmentDto {
  @ApiProperty({
    example: 'TEAM_LEAD',
    description: 'Код роли из GET /meta/roles',
  })
  @IsString()
  @MaxLength(MAX_ROLE_CODE_LENGTH)
  @Matches(ROLE_CODE)
  role!: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    nullable: true,
    description:
      'Направления из GET /references/directions. Обязательны, если у роли needsDirections = true (GET /meta/roles), остальным ролям их не указывают',
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(MAX_DIRECTIONS)
  @IsUUID(undefined, { each: true })
  directionIds?: string[] | null;
}

export class UserRolesDto {
  @ApiProperty({
    type: [RoleAssignmentDto],
    description: 'Полный набор ролей: права ролей объединяются',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_ROLES)
  // Элемент может оказаться null: тогда ошибку вернёт проверка ниже
  @ArrayUnique((assignment?: RoleAssignmentDto | null) => assignment?.role)
  @ValidateNested({ each: true })
  @Type(() => RoleAssignmentDto)
  roles!: RoleAssignmentDto[];
}
