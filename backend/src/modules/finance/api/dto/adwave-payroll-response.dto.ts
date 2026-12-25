import { ApiProperty } from '@nestjs/swagger';
import { CHANGE_SOURCES } from '../../application/adwave-payroll-changes';
import { REFRESH_STATES } from '../../application/adwave-payroll-refresh-query';

const NULLABLE_STRING = { type: String, nullable: true } as const;

export class PayrollIssueResponse {
  @ApiProperty({
    description: 'Код пропуска: RATE_MISSING, QUALITY_DECISION_MISSING…',
  })
  code!: string;
  @ApiProperty({ enum: ['NEEDS_CLARIFICATION'] }) status!: string;
  @ApiProperty({
    ...NULLABLE_STRING,
    description:
      'Что сделать: EDIT_PERIOD_FACTS, EDIT_QUALITY, EDIT_EMPLOYEE_TERMS…',
  })
  action!: string | null;
  @ApiProperty({
    required: false,
    description: 'Недостающее поле или компонент',
  })
  field?: string;
  @ApiProperty({ required: false }) periodId?: string;
  @ApiProperty({ required: false }) projectId?: string;
  @ApiProperty({ required: false }) assignmentId?: string;
  @ApiProperty({ required: false }) employeeId?: string;
  @ApiProperty({ required: false, description: 'Сотрудник: кого исправлять' })
  employeeName?: string;
  @ApiProperty({ required: false, description: 'Проект: где исправлять' })
  projectName?: string;
}

export class PayrollCheckResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ format: 'date' }) calculatedOn!: string;
  @ApiProperty({ enum: ['READY', 'NEEDS_CLARIFICATION'] }) status!: string;
  @ApiProperty() employees!: number;
  @ApiProperty({ type: [PayrollIssueResponse] })
  issues!: PayrollIssueResponse[];
}

class PayrollRefundResponse {
  @ApiProperty() periodId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty({ description: 'Возврат клиенту, ₸' }) amount!: string;
  @ApiProperty() paidDays!: number;
  @ApiProperty() periodDays!: number;
}

export class PayrollTotalsResponse {
  @ApiProperty() newParts!: string;
  @ApiProperty() salaries!: string;
  @ApiProperty() penalties!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty() incoming!: string;
  @ApiProperty() monthTotal!: string;
  @ApiProperty() preliminary!: string;
  @ApiProperty({ description: 'Остаток на будущие месяцы' }) future!: string;
  @ApiProperty() incompleteEmployees!: number;
  @ApiProperty({ type: [PayrollRefundResponse] })
  refunds!: PayrollRefundResponse[];
}

export class PayrollRunResponse {
  @ApiProperty() id!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ format: 'date' }) calculatedOn!: string;
  @ApiProperty({ enum: ['DRAFT', 'NEEDS_CLARIFICATION', 'SUPERSEDED'] })
  status!: string;
  @ApiProperty({
    description: '«Нужен пересчёт»: данные изменились после запуска',
  })
  stale!: boolean;
  @ApiProperty() version!: number;
  @ApiProperty() rulesVersion!: string;
  @ApiProperty() employeeCount!: number;
  @ApiProperty() issueCount!: number;
  @ApiProperty({ type: PayrollTotalsResponse }) totals!: PayrollTotalsResponse;
  @ApiProperty({ description: 'Создан автоматическим обновлением' })
  automatic!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class PayrollChangeResponse {
  @ApiProperty() revision!: number;
  @ApiProperty({ enum: Object.keys(CHANGE_SOURCES) }) sourceType!: string;
  @ApiProperty(NULLABLE_STRING) sourceId!: string | null;
  @ApiProperty(NULLABLE_STRING) projectId!: string | null;
  @ApiProperty(NULLABLE_STRING) projectName!: string | null;
  @ApiProperty({ type: Number, nullable: true }) versionBefore!: number | null;
  @ApiProperty({ type: Number, nullable: true }) versionAfter!: number | null;
  @ApiProperty({
    ...NULLABLE_STRING,
    description: 'null — изменение нашла фоновая проверка',
  })
  actorName!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({
    ...NULLABLE_STRING,
    description: 'Запуск, в котором правка учтена; null — ещё нет',
  })
  runId!: string | null;
}

/** Состояние обновления месяца (ТЗ 2.5): операция — пара «направление и месяц». */
export class PayrollRefreshResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({
    enum: [...REFRESH_STATES],
    description:
      'UPDATING — ждёт обновления, FAILED — сбой с причиной, LOCKED — месяц утверждён или закрыт',
  })
  state!: string;
  @ApiProperty(NULLABLE_STRING) runId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) runVersion!: number | null;
  @ApiProperty(NULLABLE_STRING) statementId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) statementRevision!:
    number | null;
  @ApiProperty({ description: 'Последняя запрошенная редакция источников' })
  requestedRevision!: number;
  @ApiProperty({ description: 'Последняя учтённая редакция источников' })
  processedRevision!: number;
  @ApiProperty({ ...NULLABLE_STRING, format: 'date-time' }) requestedAt!:
    string | null;
  @ApiProperty({ ...NULLABLE_STRING, format: 'date-time' }) lastSuccessAt!:
    string | null;
  @ApiProperty() attempts!: number;
  @ApiProperty(NULLABLE_STRING) errorCode!: string | null;
  @ApiProperty({ type: Number, nullable: true }) affectedEmployees!:
    number | null;
  @ApiProperty({ type: Number, nullable: true }) problemRows!: number | null;
  @ApiProperty() canRetry!: boolean;
  @ApiProperty({ type: [PayrollChangeResponse] })
  changes!: PayrollChangeResponse[];
}

export class PayrollMonthResponse {
  @ApiProperty({ type: PayrollRunResponse, nullable: true })
  current!: PayrollRunResponse | null;
  @ApiProperty({ type: [PayrollRunResponse] }) history!: PayrollRunResponse[];
  @ApiProperty({
    type: [PayrollIssueResponse],
    description:
      'Участники проектов, которым расчёт ничего не начисляет: роли нет в расчёте AdWave, сдельных условий и поправки по проекту нет. Ведомость это не блокирует',
  })
  uncovered!: PayrollIssueResponse[];
}

export class PayrollEmployeeRowResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() newParts!: string;
  @ApiProperty() incoming!: string;
  @ApiProperty() salary!: string;
  @ApiProperty() penalties!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty() monthTotal!: string;
  @ApiProperty() preliminary!: string;
  @ApiProperty({
    description: 'false — «Предварительно, есть неполные данные»',
  })
  complete!: boolean;
  @ApiProperty() issueCount!: number;
}

class PayrollComponentResponse {
  @ApiProperty() code!: string;
  @ApiProperty({
    description: 'Ветка правил: ACTIVE, CHURN_NOT_OUR_FAULT, SCORE…',
  })
  condition!: string;
  @ApiProperty(NULLABLE_STRING) base!: string | null;
  @ApiProperty() coefficient!: string;
  @ApiProperty({
    ...NULLABLE_STRING,
    description: 'null — значение неизвестно (пропуск)',
  })
  amount!: string | null;
  @ApiProperty({ required: false, description: 'Почему ноль' })
  zeroReason?: string;
  @ApiProperty({ required: false }) issue?: string;
  @ApiProperty({ required: false, type: Object }) details?: object;
}

class PayrollPartResponse {
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ format: 'date' }) from!: string;
  @ApiProperty({ format: 'date' }) to!: string;
  @ApiProperty() days!: number;
  @ApiProperty() periodDays!: number;
  @ApiProperty() sharePercent!: string;
  @ApiProperty({ description: 'Точная сумма без округления' }) amount!: string;
  @ApiProperty({ description: 'До тенге — только для показа' })
  rounded!: string;
}

class PayrollItemResponse {
  @ApiProperty() periodId!: string;
  @ApiProperty() assignmentId!: string;
  @ApiProperty() projectId!: string;
  @ApiProperty() projectName!: string;
  @ApiProperty({ format: 'date' }) periodStartsOn!: string;
  @ApiProperty({ format: 'date' }) periodEndsOn!: string;
  @ApiProperty() roleCode!: string;
  @ApiProperty() roleName!: string;
  @ApiProperty(NULLABLE_STRING) fullAmount!: string | null;
  @ApiProperty() complete!: boolean;
  @ApiProperty(NULLABLE_STRING) zeroReason!: string | null;
  @ApiProperty({ type: [PayrollComponentResponse] }) components!: object;
  @ApiProperty({ type: [PayrollIssueResponse] })
  issues!: PayrollIssueResponse[];
  @ApiProperty({
    type: Object,
    description:
      'Снимок: данные периода, грейд ставки, оценка, доля и даты участия',
  })
  inputs!: object;
  @ApiProperty({ type: [PayrollPartResponse] }) parts!: PayrollPartResponse[];
}

class PayrollAdjustmentResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['ADJUSTMENT', 'PENALTY'] }) kind!: string;
  @ApiProperty() amount!: string;
  @ApiProperty({ format: 'date' }) targetMonth!: string;
  @ApiProperty() reason!: string;
  @ApiProperty(NULLABLE_STRING) projectId!: string | null;
  @ApiProperty(NULLABLE_STRING) transferId!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

class PayrollEmployeeTotals {
  @ApiProperty(NULLABLE_STRING) newParts!: string | null;
  @ApiProperty(NULLABLE_STRING) incoming!: string | null;
  @ApiProperty(NULLABLE_STRING) openingBalance!: string | null;
  @ApiProperty(NULLABLE_STRING) salary!: string | null;
  @ApiProperty(NULLABLE_STRING) penalties!: string | null;
  @ApiProperty(NULLABLE_STRING) adjustments!: string | null;
  @ApiProperty(NULLABLE_STRING) monthTotal!: string | null;
  @ApiProperty(NULLABLE_STRING) preliminary!: string | null;
  @ApiProperty() monthTotalRounded!: string;
  @ApiProperty() preliminaryRounded!: string;
}

class PayrollFutureResponse {
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty({ description: 'Точная сумма' }) amount!: string;
}

export class PayrollEmployeeDetailResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
  @ApiProperty() complete!: boolean;
  @ApiProperty({ type: PayrollEmployeeTotals }) totals!: PayrollEmployeeTotals;
  @ApiProperty({
    type: Object,
    nullable: true,
    description: 'Оклад тимлида: сумма, учтённые проекты, ступень шкалы',
  })
  salary!: object | null;
  @ApiProperty({
    type: [PayrollFutureResponse],
    description: 'Остаток по будущим месяцам',
  })
  future!: PayrollFutureResponse[];
  @ApiProperty({ type: [PayrollIssueResponse] })
  issues!: PayrollIssueResponse[];
  @ApiProperty({ type: [PayrollItemResponse] }) items!: PayrollItemResponse[];
  @ApiProperty({ type: [PayrollAdjustmentResponse] })
  adjustments!: PayrollAdjustmentResponse[];
}

export class AdwaveAdjustmentRowResponse extends PayrollAdjustmentResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty({
    ...NULLABLE_STRING,
    description:
      'Ведомость закрытого месяца, к строке которой относится поправка',
  })
  sourceStatementId!: string | null;
  @ApiProperty() employeeName!: string;
  @ApiProperty(NULLABLE_STRING) projectRoleId!: string | null;
  @ApiProperty() createdById!: string;
}

export class AdwaveAdjustmentCreatedResponse {
  @ApiProperty({ type: [String] }) ids!: string[];
  @ApiProperty(NULLABLE_STRING) transferId!: string | null;
  @ApiProperty({
    type: [String],
    description: 'Месяц правки: открытый расчёт обновится сам',
  })
  affectedMonths!: string[];
}

export class AdwaveOpeningBalanceResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty({ format: 'date' }) month!: string;
  @ApiProperty() amount!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ type: [String] }) affectedMonths!: string[];
}
