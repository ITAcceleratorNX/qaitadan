import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { Omittable } from '../../../platform/http/omittable.decorator';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';

/** С запасом: у пользователя обычно одна-две роли. */
const MAX_ROLES = 20;
const MAX_DIRECTIONS = 50;

export class RoleAssignmentDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Действующая роль из GET /roles',
  })
  @IsUUID()
  roleId!: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    nullable: true,
    description:
      'Направления из GET /references/directions. Обязательны у роли с directionMode = ON_ASSIGNMENT (GET /roles), остальным ролям их не указывают: где они действуют, задано в самой роли',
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
  @ArrayUnique((assignment?: RoleAssignmentDto | null) => assignment?.roleId)
  @ValidateNested({ each: true })
  @Type(() => RoleAssignmentDto)
  roles!: RoleAssignmentDto[];
}

export class UsersQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Только те, у кого есть эта роль, включая отключённых',
  })
  @Omittable()
  @IsUUID()
  roleId?: string;
}
