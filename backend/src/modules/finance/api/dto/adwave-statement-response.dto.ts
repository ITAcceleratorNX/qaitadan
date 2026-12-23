import { ApiProperty } from '@nestjs/swagger';
import { STATEMENT_STATUSES } from '../../domain/adwave-statement';
import {
  PayrollIssueResponse,
  PayrollRunResponse,
} from './adwave-payroll-response.dto';

const NULLABLE_STRING = { type: String, nullable: true } as const;
const NULLABLE_DATE_TIME = {
  type: String,
  format: 'date-time',
  nullable: true,
} as const;
const STATUSES = [...STATEMENT_STATUSES];
const ACTIONS = ['FORM', 'SUBMIT', 'RETURN', 'APPROVE', 'CLOSE', 'EXPORT'];
const BLOCKERS = [
  'RUN_SUPERSEDED',
  'RUN_STALE',
  'RUN_INCOMPLETE',
  'TOTALS_MISMATCH',
];

export class StatementTotalsResponse {
  @ApiProperty({ description: 'Части новых периодов месяца, ₸' })
  newParts!: string;
  @ApiProperty() salaries!: string;
  @ApiProperty() penalties!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty({ description: 'Итог месяца без входящего остатка, ₸' })
  monthTotal!: string;
  @ApiProperty() incoming!: string;
  @ApiProperty({ description: 'К выплате, ₸' }) preliminary!: string;
  @ApiProperty({ description: 'Остаток на будущие месяцы, ₸' })
  future!: string;
  @ApiProperty() employees!: number;
  @ApiProperty() incompleteEmployees!: number;
}

class StatementVersionResponse {
  @ApiProperty() revision!: number;
  @ApiProperty() runId!: string;
  @ApiProperty() employeeCount!: number;
  @ApiProperty() issueCount!: number;
  @ApiProperty() preliminary!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty() createdByName!: string;
}

class StatementEventResponse {
  @ApiProperty() revision!: number;
  @ApiProperty({ enum: STATUSES, nullable: true }) fromStatus!: string | null;
  @ApiProperty({ enum: STATUSES }) toStatus!: string;
  @ApiProperty() actorName!: string;
  @ApiProperty(NULLABLE_STRING) reason!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class StatementResponse {
  @ApiProperty() id!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() directionName!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ enum: STATUSES }) status!: string;
  @ApiProperty({ description: 'Номер действующей версии' }) revision!: number;
  @ApiProperty() runId!: string;
  @ApiProperty(NULLABLE_DATE_TIME) preparedAt!: string | null;
  @ApiProperty(NULLABLE_STRING) preparedByName!: string | null;
  @ApiProperty(NULLABLE_DATE_TIME) approvedAt!: string | null;
  @ApiProperty(NULLABLE_STRING) approvedByName!: string | null;
  @ApiProperty(NULLABLE_DATE_TIME) closedAt!: string | null;
  @ApiProperty(NULLABLE_STRING) closedByName!: string | null;
  @ApiProperty({
    description:
      'После формирования изменились исходные данные или месяц пересчитан',
  })
  needsRecalculation!: boolean;
  @ApiProperty({
    type: StatementTotalsResponse,
    nullable: true,
    description: 'Итоги всей ведомости; при доступе «свои» — null',
  })
  totals!: StatementTotalsResponse | null;
  @ApiProperty({ type: Number, nullable: true }) problemRows!: number | null;
  @ApiProperty({ type: Number, nullable: true }) carryoverCount!: number | null;
  @ApiProperty({ enum: BLOCKERS, isArray: true }) blockers!: string[];
  @ApiProperty({ type: [PayrollIssueResponse] })
  issues!: PayrollIssueResponse[];
  @ApiProperty() visibleEmployees!: number;
  @ApiProperty({ enum: ACTIONS, isArray: true }) actions!: string[];
  @ApiProperty({ type: [StatementVersionResponse] })
  versions!: StatementVersionResponse[];
  @ApiProperty({ type: [StatementEventResponse] })
  events!: StatementEventResponse[];
}

export class StatementMonthResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ type: PayrollRunResponse, nullable: true })
  currentRun!: PayrollRunResponse | null;
  @ApiProperty({ type: StatementResponse, nullable: true })
  statement!: StatementResponse | null;
  @ApiProperty({
    enum: ACTIONS,
    isArray: true,
    description: 'Действия, пока ведомости нет: сформировать',
  })
  actions!: string[];
}

export class StatementIdResponse {
  @ApiProperty() id!: string;
}

class StatementComponentResponse {
  @ApiProperty() code!: string;
  @ApiProperty(NULLABLE_STRING) amount!: string | null;
  @ApiProperty(NULLABLE_STRING) zeroReason!: string | null;
}

class StatementPartResponse {
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty() days!: number;
  @ApiProperty() periodDays!: number;
  @ApiProperty() sharePercent!: string;
  @ApiProperty() amount!: string;
  @ApiProperty({ description: 'Часть за месяц ведомости' }) current!: boolean;
  @ApiProperty({ description: 'Сумма закреплена переносом закрытого месяца' })
  carried!: boolean;
}

class StatementProjectResponse {
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty() periodId!: string;
  @ApiProperty({ format: 'date' }) periodStartsOn!: string;
  @ApiProperty({ format: 'date' }) periodEndsOn!: string;
  @ApiProperty() fullAmount!: string;
  @ApiProperty(NULLABLE_STRING) rateGrade!: string | null;
  @ApiProperty() sharePercent!: string;
  @ApiProperty({ type: [StatementComponentResponse] })
  components!: StatementComponentResponse[];
  @ApiProperty({ type: [String] }) issueCodes!: string[];
  @ApiProperty({ type: [StatementPartResponse] })
  parts!: StatementPartResponse[];
}

export class StatementRoleResponse {
  @ApiProperty() projectRoleId!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty({ type: [StatementProjectResponse] })
  projects!: StatementProjectResponse[];
}

export class StatementAdjustmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['ADJUSTMENT', 'PENALTY'] }) kind!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() reason!: string;
  @ApiProperty({ format: 'date' }) targetMonth!: string;
  @ApiProperty(NULLABLE_STRING) sourceStatementId!: string | null;
}

export class StatementRowResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() newParts!: string;
  @ApiProperty() incoming!: string;
  @ApiProperty() salary!: string;
  @ApiProperty({ type: Number, nullable: true }) salaryProjectCount!:
    number | null;
  @ApiProperty() penalties!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty() monthTotal!: string;
  @ApiProperty() preliminary!: string;
  @ApiProperty() future!: string;
  @ApiProperty() complete!: boolean;
  @ApiProperty({ type: [String] }) issueCodes!: string[];
  @ApiProperty({ type: [StatementRoleResponse] })
  roles!: StatementRoleResponse[];
  @ApiProperty({ type: [StatementAdjustmentResponse] })
  adjustmentRows!: StatementAdjustmentResponse[];
}

class PageMetaResponse {
  @ApiProperty() total!: number;
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
}

export class StatementRowsResponse {
  @ApiProperty() revision!: number;
  @ApiProperty({ description: 'К выплате по отбору — не итог всей ведомости' })
  selectedPreliminary!: string;
  @ApiProperty({ type: [StatementRowResponse] }) items!: StatementRowResponse[];
  @ApiProperty({ type: PageMetaResponse }) meta!: PageMetaResponse;
}

class ChangeDaysResponse {
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty() days!: number;
  @ApiProperty() periodDays!: number;
}

class ChangeDetailResponse {
  @ApiProperty({ enum: ['PART', 'COMPONENT', 'SALARY', 'ADJUSTMENT'] })
  kind!: string;
  @ApiProperty(NULLABLE_STRING) projectId!: string | null;
  @ApiProperty(NULLABLE_STRING) projectName!: string | null;
  @ApiProperty(NULLABLE_STRING) roleName!: string | null;
  @ApiProperty({
    ...NULLABLE_STRING,
    description: 'Код компонента или вид поправки',
  })
  code!: string | null;
  @ApiProperty(NULLABLE_STRING) month!: string | null;
  @ApiProperty(NULLABLE_STRING) reason!: string | null;
  @ApiProperty({ type: ChangeDaysResponse, nullable: true })
  daysBefore!: ChangeDaysResponse | null;
  @ApiProperty({ type: ChangeDaysResponse, nullable: true })
  daysAfter!: ChangeDaysResponse | null;
  @ApiProperty(NULLABLE_STRING) before!: string | null;
  @ApiProperty(NULLABLE_STRING) after!: string | null;
  @ApiProperty() delta!: string;
}

class ChangeReasonResponse {
  @ApiProperty({ description: 'Вид правки: QUALITY, TEAM, PERIOD, RATE …' })
  sourceType!: string;
  @ApiProperty(NULLABLE_STRING) projectId!: string | null;
  @ApiProperty(NULLABLE_STRING) projectName!: string | null;
  @ApiProperty(NULLABLE_STRING) actorName!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class DiscrepancyLineResponse {
  @ApiProperty({ enum: ['PART', 'SALARY'] }) kind!: string;
  @ApiProperty(NULLABLE_STRING) projectId!: string | null;
  @ApiProperty(NULLABLE_STRING) projectName!: string | null;
  @ApiProperty(NULLABLE_STRING) periodId!: string | null;
  @ApiProperty(NULLABLE_STRING) roleName!: string | null;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty() before!: string;
  @ApiProperty() after!: string;
  @ApiProperty() delta!: string;
}

class DiscrepancyRowResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() delta!: string;
  @ApiProperty({
    description: 'Уже учтено поправками открытых месяцев по этой ведомости',
  })
  compensated!: string;
  @ApiProperty({ description: 'Осталось учесть поправкой' }) remaining!: string;
  @ApiProperty({ type: [DiscrepancyLineResponse] })
  lines!: DiscrepancyLineResponse[];
}

export class StatementDiscrepanciesResponse {
  @ApiProperty() statementId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ description: 'Утверждена или закрыта: суммы не меняются' })
  protected!: boolean;
  @ApiProperty({
    description: 'Пропусков в новых данных: разница по этим строкам неизвестна',
  })
  unresolved!: number;
  @ApiProperty() canAdjust!: boolean;
  @ApiProperty({ type: [DiscrepancyRowResponse] })
  rows!: DiscrepancyRowResponse[];
}

class StatementChangeResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty({ enum: ['ADDED', 'REMOVED', 'CHANGED'] }) change!: string;
  @ApiProperty(NULLABLE_STRING) before!: string | null;
  @ApiProperty(NULLABLE_STRING) after!: string | null;
  @ApiProperty() delta!: string;
  @ApiProperty({ type: [String] }) fields!: string[];
  @ApiProperty({ type: [ChangeDetailResponse] })
  details!: ChangeDetailResponse[];
}

export class StatementChangesResponse {
  @ApiProperty() revision!: number;
  @ApiProperty({ type: Number, nullable: true }) previousRevision!:
    number | null;
  @ApiProperty({ type: [StatementChangeResponse] })
  rows!: StatementChangeResponse[];
  @ApiProperty(NULLABLE_STRING) totalBefore!: string | null;
  @ApiProperty() totalAfter!: string;
  @ApiProperty(NULLABLE_STRING) delta!: string | null;
  @ApiProperty({ type: [ChangeReasonResponse] })
  reasons!: ChangeReasonResponse[];
}
