import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { Omittable } from '../../../../platform/http/omittable.decorator';
import { IsBusinessDate } from '../../../../platform/time/is-business-date.decorator';
import type { AnalyticsFilter } from '../../application/analytics.reader';

const STATES = ['OK', 'NO_DATA', 'NO_ACCESS'];
const STATE_DOC =
  'OK — посчитано (нули — настоящие нули); NO_DATA — в области нет записей; NO_ACCESS — нет права на источник';

export class AnalyticsQueryDto implements AnalyticsFilter {
  @ApiPropertyOptional({ description: 'С даты; по умолчанию — начало месяца' })
  @Omittable()
  @IsBusinessDate()
  from?: string;
  @ApiPropertyOptional({ description: 'По дату; по умолчанию — сегодня' })
  @Omittable()
  @IsBusinessDate()
  to?: string;
  @ApiPropertyOptional() @Omittable() @IsUUID() directionId?: string;
  @ApiPropertyOptional({
    description: 'Ответственный сделки или проекта (учётная запись)',
  })
  @Omittable()
  @IsUUID()
  responsibleUserId?: string;
}

export class CountedResponse {
  @ApiProperty() key!: string;
  @ApiProperty() name!: string;
  @ApiProperty() count!: number;
}

export class SignedContractsResponse {
  @ApiProperty() count!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Сумма в ₸; null — не рассчитано: у части договоров нет курса',
  })
  amountKzt!: string | null;
  @ApiProperty({ description: 'Договоров без курса к ₸' }) withoutRate!: number;
}

export class SalesDataResponse {
  @ApiProperty({ description: 'Новые сделки по дате создания' })
  newDeals!: number;
  @ApiProperty({
    type: [CountedResponse],
    description: 'Открытые сделки по стадиям на дату снимка',
  })
  byStage!: CountedResponse[];
  @ApiProperty({ description: 'Отказы по дате перехода' }) lostDeals!: number;
  @ApiProperty({ type: [CountedResponse] }) lostReasons!: CountedResponse[];
  @ApiProperty({
    type: SignedContractsResponse,
    nullable: true,
    description: 'null — нет права на договоры',
  })
  signedContracts!: SignedContractsResponse | null;
}

export class ProjectRowResponse {
  @ApiProperty() projectId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() status!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() directionName!: string;
  @ApiProperty({ type: String, nullable: true })
  responsibleName!: string | null;
  @ApiProperty() teamSize!: number;
  @ApiProperty({ type: String, format: 'date', nullable: true })
  prolongationDueOn!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Сумма договора периода в ₸: только при праве на договор проекта; null — нет курса или версии',
  })
  amountKzt?: string | null;
}

export class ProjectsDataResponse {
  @ApiProperty({ description: 'Действующие проекты на дату снимка' })
  active!: number;
  @ApiProperty({ type: [CountedResponse] }) byDirection!: CountedResponse[];
  @ApiProperty({ type: [ProjectRowResponse] }) items!: ProjectRowResponse[];
}

export class EmployeeLoadResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() fullName!: string;
  @ApiProperty({ description: 'Уникальных проектов' }) projects!: number;
}

export class PlanFactResponse {
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() periodId!: string;
  @ApiProperty({ format: 'date' }) periodStartsOn!: string;
  @ApiProperty({ format: 'date' }) periodEndsOn!: string;
  @ApiProperty() item!: string;
  @ApiProperty({
    description: 'Единица работ: объёмы разных единиц не складываются',
  })
  workUnitName!: string;
  @ApiProperty({ type: String, nullable: true }) planned!: string | null;
  @ApiProperty({ type: String, nullable: true }) personalPlan!: string | null;
  @ApiProperty() accepted!: string;
  @ApiProperty({ type: String, nullable: true }) remaining!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Принято / план × 100; null при нулевом плане («—»)',
  })
  percent!: string | null;
}

export class TeamDataResponse {
  @ApiProperty() activeAssignments!: number;
  @ApiProperty({ type: [EmployeeLoadResponse] })
  employees!: EmployeeLoadResponse[];
  @ApiProperty({ type: [PlanFactResponse] }) planFact!: PlanFactResponse[];
}

export class AccrualTotalsResponse {
  @ApiProperty({ description: 'Подтверждённые: утверждённые и выплаченные, ₸' })
  confirmedKzt!: string;
  @ApiProperty({ description: 'Предварительные (черновики), ₸' })
  preliminaryKzt!: string;
  @ApiProperty() count!: number;
}

export class EconomicsTotalsResponse {
  @ApiProperty({ description: 'Периодов в выборке' }) periods!: number;
  @ApiProperty({ description: 'Из них с расчётом экономики' })
  calculated!: number;
  @ApiProperty() plannedRevenue!: string;
  @ApiProperty({ description: 'Плановая себестоимость (ФОТ)' })
  costTotal!: string;
  @ApiProperty() margin!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Сумма маржи / сумма плановой выручки × 100; null — не у всех периодов есть расчёт',
  })
  weightedMarginPct!: string | null;
}

export class FinanceDataResponse {
  @ApiProperty({
    type: AccrualTotalsResponse,
    nullable: true,
    description: 'null — нет права на начисления',
  })
  accruals!: AccrualTotalsResponse | null;
  @ApiProperty({
    type: EconomicsTotalsResponse,
    nullable: true,
    description: 'null — нет права на маржу',
  })
  economics!: EconomicsTotalsResponse | null;
}

export class ProlongationDataResponse {
  @ApiProperty({ description: 'Ожидают итога, дата в выбранном интервале' })
  upcoming!: number;
  @ApiProperty({ description: 'Дата прошла, итога нет — на дату снимка' })
  overdue!: number;
  @ApiProperty() extended!: number;
  @ApiProperty() notExtended!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Продлённые / с итогом × 100; null — итогов нет («—»)',
  })
  ratePct!: string | null;
  @ApiProperty({ type: [CountedResponse] }) reasons!: CountedResponse[];
}

function block<T>(data: new () => T, name: string) {
  class Block {
    @ApiProperty({ enum: STATES, description: STATE_DOC }) state!: string;
    @ApiProperty({ type: data, nullable: true }) data!: T | null;
  }
  Object.defineProperty(Block, 'name', { value: name });
  return Block;
}

export class SalesBlockResponse extends block(
  SalesDataResponse,
  'SalesBlockResponse',
) {}
export class ProjectsBlockResponse extends block(
  ProjectsDataResponse,
  'ProjectsBlockResponse',
) {}
export class TeamBlockResponse extends block(
  TeamDataResponse,
  'TeamBlockResponse',
) {}
export class FinanceBlockResponse extends block(
  FinanceDataResponse,
  'FinanceBlockResponse',
) {}
export class ProlongationBlockResponse extends block(
  ProlongationDataResponse,
  'ProlongationBlockResponse',
) {}

export class AnalyticsOverviewResponse {
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty({
    format: 'date',
    description: 'Дата снимка текущих состояний',
  })
  asOf!: string;
  @ApiProperty({ type: SalesBlockResponse }) sales!: SalesBlockResponse;
  @ApiProperty({ type: ProjectsBlockResponse })
  projects!: ProjectsBlockResponse;
  @ApiProperty({ type: TeamBlockResponse }) team!: TeamBlockResponse;
  @ApiProperty({ type: FinanceBlockResponse }) finance!: FinanceBlockResponse;
  @ApiProperty({ type: ProlongationBlockResponse })
  prolongation!: ProlongationBlockResponse;
}
