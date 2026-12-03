import { ApiProperty } from '@nestjs/swagger';

/** Заглушка: отчётные периоды появятся вместе с отчётами. */
export class ReportingPeriodsResponse {
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    description: 'Пока всегда пусто',
  })
  items!: never[];
  @ApiProperty() message!: string;
}
