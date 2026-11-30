import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Role } from '@prisma/client';

const MAX_ROLES = Object.keys(Role).length;
const MAX_DIRECTIONS = 50;

export class RoleAssignmentDto {
  @ApiProperty({ enum: Role, enumName: 'Role', example: Role.TEAM_LEAD })
  @IsEnum(Role)
  role!: Role;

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
