import { ApiProperty } from '@nestjs/swagger';
import { LEVELS } from '../../policy/account-level';
import { P, SCOPES } from '../../policy/permissions';
import { DIRECTION_MODES } from '../../policy/role-definition';

const LEVEL = { enum: LEVELS, enumName: 'AccountLevel' } as const;
const SCOPE = { enum: SCOPES, enumName: 'Scope' } as const;
const MODE = { enum: DIRECTION_MODES, enumName: 'RoleDirectionMode' } as const;

export class RoleGrantResponse {
  @ApiProperty({ example: 'deals' }) resource!: string;
  @ApiProperty({ example: 'READ' }) level!: string;
  @ApiProperty(SCOPE) scope!: string;
}

export class RolePermissionResponse {
  @ApiProperty({ enum: Object.values(P), enumName: 'Permission' })
  permission!: string;
  @ApiProperty(SCOPE) scope!: string;
}

/** Роль в списке: из него же выбирают роли в форме пользователя. */
export class RoleSummaryResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty({
    description:
      'Администратор, CEO, опер. директор: не меняются, выдаются только командой на сервере',
  })
  isSystem!: boolean;
  @ApiProperty({
    description:
      'false — роль в архиве: выдать её нельзя, у кого она есть — остаётся',
  })
  isActive!: boolean;
  @ApiProperty(MODE) directionMode!: string;
  @ApiProperty({
    ...LEVEL,
    description:
      'Вычисляется по правам: STANDARD выдаёт администратор, MANAGEMENT — CEO и опер. директор, SERVER — только команда на сервере',
  })
  level!: string;
  @ApiProperty({
    description: 'У скольких пользователей роль, включая отключённых',
  })
  holders!: number;
  @ApiProperty({ description: 'Передайте в PATCH /roles/{id}' })
  version!: number;
}

export class RoleResponse extends RoleSummaryResponse {
  @ApiProperty({
    type: [String],
    description: 'Направления роли с режимом FIXED',
  })
  directionIds!: string[];
  @ApiProperty({
    type: [RoleGrantResponse],
    description: 'Уровни ресурсов каталога. У системной роли — пусто',
  })
  grants!: RoleGrantResponse[];
  @ApiProperty({
    type: [RolePermissionResponse],
    description:
      'Разрешения, которые роль даёт на самом деле, в том числе у системной',
  })
  permissions!: RolePermissionResponse[];
}

class LevelChangeResponse {
  @ApiProperty({ ...LEVEL, nullable: true, description: 'null — новая роль' })
  from!: string | null;
  @ApiProperty(LEVEL) to!: string;
}

class DirectionModeChangeResponse {
  @ApiProperty({ ...MODE, nullable: true }) from!: string | null;
  @ApiProperty(MODE) to!: string;
}

class GrantChangeResponse {
  @ApiProperty() resource!: string;
  @ApiProperty(SCOPE) scope!: string;
  @ApiProperty() from!: string;
  @ApiProperty() to!: string;
}

class GrantsDiffResponse {
  @ApiProperty({ type: [RoleGrantResponse] }) added!: RoleGrantResponse[];
  @ApiProperty({ type: [GrantChangeResponse], description: 'Уровень сменился' })
  changed!: GrantChangeResponse[];
  @ApiProperty({ type: [RoleGrantResponse] }) removed!: RoleGrantResponse[];
}

class DirectionsDiffResponse {
  @ApiProperty({ type: [String] }) added!: string[];
  @ApiProperty({ type: [String] }) removed!: string[];
}

export class RoleProblemResponse {
  @ApiProperty({
    example: 'ROLE_REQUIRES_RESOURCE',
    description: 'Код ошибки, с которой сохранение откажет',
  })
  code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ type: 'object', additionalProperties: true })
  details!: Record<string, unknown>;
}

/** Окно «Что изменится» (§2 плана ролей). */
export class RoleDiffResponse {
  @ApiProperty({ type: LevelChangeResponse }) level!: LevelChangeResponse;
  @ApiProperty({
    description: 'У скольких пользователей доступ изменится сразу',
  })
  holders!: number;
  @ApiProperty({ type: GrantsDiffResponse }) grants!: GrantsDiffResponse;
  @ApiProperty({ type: DirectionModeChangeResponse })
  directionMode!: DirectionModeChangeResponse;
  @ApiProperty({ type: DirectionsDiffResponse })
  directions!: DirectionsDiffResponse;
  @ApiProperty({
    type: [RoleProblemResponse],
    description: 'Пусто — роль можно сохранить',
  })
  problems!: RoleProblemResponse[];
}
