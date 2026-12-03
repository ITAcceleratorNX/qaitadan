import { ApiProperty } from '@nestjs/swagger';

/** Ссылка на запись справочника внутри другой записи. */
export class ReferenceRefResponse {
  @ApiProperty() id!: string;
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}

/** Запись простого справочника: только общие поля (§4.4 плана). */
export class ReferenceResponse extends ReferenceRefResponse {
  @ApiProperty() isActive!: boolean;
  @ApiProperty({ type: 'integer' }) sortOrder!: number;
}
