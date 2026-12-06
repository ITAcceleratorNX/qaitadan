import { ApiProperty } from '@nestjs/swagger';
import { ACCESS_SECTIONS } from '../../policy/access-catalog';
import { P, SCOPES } from '../../policy/permissions';
import { DIRECTION_MODES } from '../../policy/role-definition';

const SCOPE = { enum: SCOPES, enumName: 'Scope' } as const;

class LabelResponse {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

class AccessRequirementResponse {
  @ApiProperty() resource!: string;
  @ApiProperty({ description: 'Уровень не ниже этого' }) level!: string;
}

class AccessLevelResponse {
  @ApiProperty({ example: 'READ' }) code!: string;
  @ApiProperty({ example: 'Только чтение' }) name!: string;
  @ApiProperty({
    enum: Object.values(P),
    enumName: 'Permission',
    isArray: true,
    description: 'Разрешения уровня, включая разрешения предыдущих',
  })
  permissions!: string[];
  @ApiProperty({ ...SCOPE, isArray: true, description: 'Где уровень выдают' })
  scopes!: string[];
  @ApiProperty({
    description:
      'Открывает чужие деньги, маржу, ставки, личные данные или изменения справочников: роль с ним в любой области, кроме SELF, — уровня MANAGEMENT',
  })
  sensitive!: boolean;
  @ApiProperty({
    type: [AccessRequirementResponse],
    description: 'Что ещё должно быть у роли: в той же области или во всех',
  })
  requires!: AccessRequirementResponse[];
}

class AccessResourceResponse {
  @ApiProperty({ example: 'deals' }) code!: string;
  @ApiProperty({
    enum: Object.keys(ACCESS_SECTIONS),
    enumName: 'AccessSection',
  })
  section!: string;
  @ApiProperty({ example: 'Сделки и КП' }) name!: string;
  @ApiProperty({
    type: [AccessLevelResponse],
    description: 'От узкого к широкому: каждый включает предыдущий',
  })
  levels!: AccessLevelResponse[];
}

class ScopeLabelResponse {
  @ApiProperty(SCOPE) code!: string;
  @ApiProperty() name!: string;
}

class DirectionModeLabelResponse {
  @ApiProperty({ enum: DIRECTION_MODES, enumName: 'RoleDirectionMode' })
  code!: string;
  @ApiProperty() name!: string;
}

/** Из чего собирают роли (§3.1 плана ролей). */
export class AccessCatalogResponse {
  @ApiProperty({ type: [LabelResponse] }) sections!: LabelResponse[];
  @ApiProperty({ type: [AccessResourceResponse] })
  resources!: AccessResourceResponse[];
  @ApiProperty({ type: [ScopeLabelResponse] }) scopes!: ScopeLabelResponse[];
  @ApiProperty({ type: [DirectionModeLabelResponse] })
  directionModes!: DirectionModeLabelResponse[];
}
