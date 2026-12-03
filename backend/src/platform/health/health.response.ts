import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Состояние проверок: { имя: { status: 'up' | 'down', … } }. */
const INDICATORS = {
  type: 'object' as const,
  additionalProperties: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string', enum: ['up', 'down'] } },
    additionalProperties: true,
  },
};

/** Ответ Terminus внутри общего конверта. */
export class HealthStatusResponse {
  @ApiProperty({ enum: ['ok', 'error', 'shutting_down'] }) status!: string;
  @ApiPropertyOptional(INDICATORS) info?: object;
  @ApiPropertyOptional(INDICATORS) error?: object;
  @ApiProperty(INDICATORS) details!: object;
}
