import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { LEVELS } from '../account-level';

export class RoleInfoResponse {
  @ApiProperty({ enum: Role, enumName: 'Role' }) code!: Role;
  @ApiProperty() nameRu!: string;
  @ApiProperty() purpose!: string;
  /** Кто выдаёт роль; CLOSED — никто, пока не согласован её доступ. */
  @ApiProperty({ enum: [...LEVELS, 'CLOSED'], enumName: 'RoleLevel' })
  level!: string;
  @ApiProperty({ description: 'При выдаче роли нужно указать направления' })
  needsDirections!: boolean;
}

export class RoleListResponse {
  @ApiProperty({ type: [RoleInfoResponse] }) items!: RoleInfoResponse[];
}
