import { ApiProperty } from '@nestjs/swagger';
import { LEVELS } from '../../policy/account-level';

export class RoleInfoResponse {
  @ApiProperty({
    example: 'TEAM_LEAD',
    description: 'По коду роль выдают в POST /users и PUT /users/{id}/roles',
  })
  code!: string;
  @ApiProperty() nameRu!: string;
  @ApiProperty() purpose!: string;
  /** Кто выдаёт роль; CLOSED — роль в архиве, выдать её нельзя. */
  @ApiProperty({ enum: [...LEVELS, 'CLOSED'], enumName: 'RoleLevel' })
  level!: string;
  @ApiProperty({ description: 'При выдаче роли нужно указать направления' })
  needsDirections!: boolean;
}

export class RoleListResponse {
  @ApiProperty({ type: [RoleInfoResponse] }) items!: RoleInfoResponse[];
}
