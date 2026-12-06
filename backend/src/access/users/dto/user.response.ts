import { ApiProperty } from '@nestjs/swagger';
import { LEVELS } from '../../policy/account-level';
import { P, SCOPES } from '../../policy/permissions';

export class RoleAssignmentResponse {
  @ApiProperty({ format: 'uuid' }) roleId!: string;
  @ApiProperty({ example: 'Тимлид', description: 'Название роли сейчас' })
  name!: string;
  @ApiProperty({
    type: [String],
    nullable: true,
    description:
      'Где действует роль: null — во всех направлениях; у роли с directionMode = FIXED — её направления, у ON_ASSIGNMENT — выбранные при выдаче',
  })
  directionIds!: string[] | null;
}

export class RoleRefResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'Тимлид' }) name!: string;
}

/** Учётная запись без хеша пароля: toUserView. */
export class UserResponse {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ type: [RoleAssignmentResponse] })
  roles!: RoleAssignmentResponse[];
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ description: 'Действует одноразовый пароль' })
  mustChangePassword!: boolean;
  @ApiProperty({ type: Date, nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

/** Для списка пользователей: по уровню фронтенд решает, какие действия показать. */
export class ManagedUserResponse extends UserResponse {
  @ApiProperty({ enum: LEVELS, enumName: 'AccountLevel' }) level!: string;
}

export class UserWithPasswordResponse {
  @ApiProperty({ type: ManagedUserResponse }) user!: ManagedUserResponse;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Показывается один раз; null — пароль не менялся',
  })
  oneTimePassword!: string | null;
}

export class AssigneeResponse {
  @ApiProperty() id!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ type: [RoleRefResponse] })
  roles!: RoleRefResponse[];
}

export class AssigneeListResponse {
  @ApiProperty({ type: [AssigneeResponse] }) items!: AssigneeResponse[];
}

export class GrantResponse {
  @ApiProperty({ enum: Object.values(P), enumName: 'Permission' })
  permission!: string;
  @ApiProperty({ enum: SCOPES, enumName: 'Scope' }) scope!: string;
  @ApiProperty({
    type: [String],
    nullable: true,
    description: 'null — во всех направлениях',
  })
  directionIds!: string[] | null;
}

/** Текущий пользователь: по grants фронтенд показывает разделы и кнопки. */
export class SessionUserResponse extends UserResponse {
  @ApiProperty({ type: String, nullable: true }) employeeId!: string | null;
  @ApiProperty({ type: [GrantResponse] }) grants!: GrantResponse[];
}

/** Ответ входа, обновления сессии и смены пароля. Refresh-токен — только в cookie. */
export class SessionResponse {
  @ApiProperty() accessToken!: string;
  @ApiProperty() expiresInSeconds!: number;
  @ApiProperty({ type: SessionUserResponse }) user!: SessionUserResponse;
}
