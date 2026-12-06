import { ApiProperty } from '@nestjs/swagger';
import { AuditAction } from '@prisma/client';

export class PersonRefResponse {
  @ApiProperty() id!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null — учётной записи уже нет',
  })
  fullName!: string | null;
}

const CHANGES = {
  type: 'object',
  nullable: true,
  description: 'Изменённые поля: { поле: { from, to } }',
  additionalProperties: {
    type: 'object',
    properties: { from: {}, to: {} },
  },
} as const;

/** Событие истории записи (GET /audit). */
export class AuditEventResponse {
  @ApiProperty() id!: string;
  @ApiProperty() occurredAt!: Date;
  @ApiProperty({ type: String, nullable: true }) requestId!: string | null;
  @ApiProperty({ type: String, nullable: true }) ip!: string | null;
  @ApiProperty({ enum: AuditAction, enumName: 'AuditAction' })
  action!: AuditAction;
  @ApiProperty() entityType!: string;
  @ApiProperty() entityId!: string;
  @ApiProperty(CHANGES) changes!: Record<string, unknown> | null;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty({
    type: PersonRefResponse,
    nullable: true,
    description: 'Кто это сделал; null — система или команда на сервере',
  })
  actor!: PersonRefResponse | null;
}

export class RoleNameResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
}

/** Событие журнала доступов: ещё и чья это учётная запись или какая роль. */
export class AccessEventResponse extends AuditEventResponse {
  @ApiProperty({
    type: PersonRefResponse,
    nullable: true,
    description: 'Чья учётная запись (entityType = User); null у события роли',
  })
  user!: PersonRefResponse | null;
  @ApiProperty({
    type: RoleNameResponse,
    nullable: true,
    description:
      'Какая роль изменилась (entityType = Role), с нынешним названием; иначе null',
  })
  role!: RoleNameResponse | null;
}

class CursorMeta {
  @ApiProperty() limit!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Передайте в after, чтобы получить более старые; null — больше нет',
  })
  nextAfter!: string | null;
}

export class AuditEventPageResponse {
  @ApiProperty({ type: [AuditEventResponse] }) items!: AuditEventResponse[];
  @ApiProperty({ type: CursorMeta }) meta!: CursorMeta;
}

export class AccessEventPageResponse {
  @ApiProperty({ type: [AccessEventResponse] }) items!: AccessEventResponse[];
  @ApiProperty({ type: CursorMeta }) meta!: CursorMeta;
}
