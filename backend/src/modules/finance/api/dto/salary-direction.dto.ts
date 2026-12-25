import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsUUID, Matches, Min } from 'class-validator';
import { Nullable } from '../../../../platform/http/nullable.decorator';
import { Text } from '../../../../platform/http/text.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type { SalaryDirectionInput } from '../../application/payroll-statement/salary-directions.service';

export class SalaryDirectionDto implements SalaryDirectionInput {
  @ApiProperty({
    type: Number,
    nullable: true,
    minimum: 1,
    description: 'versionNo последней записи; null — записей ещё нет',
  })
  @Nullable()
  @IsInt()
  @Min(1)
  expectedVersion!: number | null;
  @ApiProperty({
    format: 'uuid',
    description: 'Одно из направлений сотрудника',
  })
  @IsUUID()
  directionId!: string;
  @ApiProperty({
    example: '2027-01-01',
    description: 'С какого месяца оклад учитывает это направление',
  })
  @IsBusinessDate()
  @Matches(/^\d{4}-\d{2}-01$/)
  effectiveMonth!: string;
  @ApiProperty({ maxLength: 1000, description: 'Основание' })
  @Text(1000)
  reason!: string;
}

class SalaryDirectionOptionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({
    description:
      'Зарплату считает AdWave: его ведомость пока учитывает только оклад по шкале проектов',
  })
  adwavePay!: boolean;
}
class SalaryDirectionVersionResponse {
  @ApiProperty() versionNo!: number;
  @ApiProperty() directionId!: string;
  @ApiProperty() directionName!: string;
  @ApiProperty({ example: '2027-01-01' }) effectiveMonth!: string;
  @ApiProperty() reason!: string;
  @ApiProperty() createdByName!: string;
  @ApiProperty() createdAt!: string;
}
export class SalaryDirectionsResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty({
    example: '2027-01-01',
    description: 'Текущий месяц, к которому относится currentDirectionId',
  })
  month!: string;
  @ApiProperty({ type: [SalaryDirectionOptionResponse] })
  directions!: SalaryDirectionOptionResponse[];
  @ApiProperty({
    description: 'false — направление одно, выбирать не нужно',
  })
  isRequired!: boolean;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Чья ведомость учитывает оклад; null — не выбрано, ведомость утвердить нельзя',
  })
  currentDirectionId!: string | null;
  @ApiProperty({
    type: [SalaryDirectionVersionResponse],
    description: 'Все записи, последняя сверху',
  })
  versions!: SalaryDirectionVersionResponse[];
}
