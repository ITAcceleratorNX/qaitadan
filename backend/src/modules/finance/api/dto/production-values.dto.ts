import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const NULLABLE = { type: String, nullable: true } as const;

/** Статьи экономики периода Production: одни и те же в карточке, отчёте и расшифровке. */
export class ProductionPlanResponse {
  @ApiProperty(NULLABLE) check!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'В плане null — «Нет разбивки плана»: известна только команда',
  })
  fot!: string | null;
  @ApiProperty(NULLABLE) contractors!: string | null;
  @ApiProperty({ ...NULLABLE, description: 'ФОТ и подряд вместе' })
  team!: string | null;
  @ApiProperty(NULLABLE) tax!: string | null;
  @ApiProperty(NULLABLE) admin!: string | null;
  @ApiProperty(NULLABLE) cost!: string | null;
  @ApiProperty(NULLABLE) margin!: string | null;
  @ApiProperty({
    ...NULLABLE,
    description: 'Доля: 0,4129 — это 41,29 %; в отклонении — проц. пункты',
  })
  marginPct!: string | null;
}
export class ProductionFactResponse extends ProductionPlanResponse {
  @ApiProperty(NULLABLE) teamConfirmed!: string | null;
  @ApiProperty(NULLABLE) teamPreliminary!: string | null;
}
export class ProductionKnownResponse {
  @ApiProperty({ description: 'Известная часть ФОТ, когда посчитано не всё' })
  fot!: string;
  @ApiProperty() contractors!: string;
}
export class ProductionReasonResponse {
  @ApiProperty() code!: string;
  @ApiPropertyOptional({ enum: ['FOT', 'CONTRACTORS'] }) article?: string;
  @ApiPropertyOptional({ format: 'date' }) month?: string;
  @ApiPropertyOptional({ description: 'Код блокера начисления' })
  issue?: string;
}
export class LateAdjustmentsResponse {
  @ApiProperty() count!: number;
  @ApiProperty() amount!: string;
  @ApiProperty() marginEffect!: string;
  @ApiProperty({ ...NULLABLE, format: 'date-time' }) lastAt!: string | null;
}
export class ProductionMonthResponse {
  @ApiProperty({ format: 'date', description: 'Месяц работы' }) month!: string;
  @ApiProperty() fot!: string;
  @ApiProperty() contractors!: string;
  @ApiProperty() confirmed!: string;
  @ApiProperty() preliminary!: string;
}
