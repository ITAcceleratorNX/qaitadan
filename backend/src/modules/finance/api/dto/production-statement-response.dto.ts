import { ApiProperty } from '@nestjs/swagger';
import { type EnumCode, enumCodes } from '../../../directory';
import {
  RECIPIENT_TYPES,
  type RecipientType,
} from '../../application/production-payroll/payroll-registry';
import {
  STATEMENT_ACTIONS,
  STATEMENT_BLOCKERS,
  type StatementAction,
  type StatementBlocker,
} from '../../domain/payroll-statement';
import {
  PayrollLineCommonResponse,
  PayrollLineProjectResponse,
  PayrollLineRecipientResponse,
} from './production-payroll-line.dto';
import { ProductionPayrollRunResponse } from './production-payroll.dto';

class ProductionStatementAmountsResponse {
  @ApiProperty({ description: 'Начисления месяца без входящего остатка' })
  accrued!: string;
  @ApiProperty({
    description: 'Остаток ставок за период, начатый в прошлых месяцах',
  })
  incoming!: string;
  @ApiProperty({
    description: 'К выплате: начисления месяца и входящий остаток',
  })
  payable!: string;
  @ApiProperty({
    description: 'Остаток следующих месяцев: в выплату не входит',
  })
  future!: string;
}
class ProductionStatementGroupTotalsResponse extends ProductionStatementAmountsResponse {
  @ApiProperty() recipientCount!: number;
}
export class ProductionStatementTotalsResponse {
  @ApiProperty({ type: ProductionStatementGroupTotalsResponse })
  employees!: ProductionStatementGroupTotalsResponse;
  @ApiProperty({
    type: ProductionStatementGroupTotalsResponse,
    description: 'Внешние исполнители: в итог сотрудников не входят',
  })
  partners!: ProductionStatementGroupTotalsResponse;
  @ApiProperty({ description: 'Строк, которые не дают утвердить ведомость' })
  issueCount!: number;
  @ApiProperty({
    description: 'Из них — без направления, которое учитывает оклад',
  })
  undecidedCount!: number;
  @ApiProperty({ description: 'Строк «Ожидает события»: в сумму не входят' })
  awaitingCount!: number;
  @ApiProperty({
    description: 'Строк, которые учитывает ведомость другого направления',
  })
  separateCount!: number;
}

class ProductionStatementRunResponse {
  @ApiProperty() id!: string;
  @ApiProperty() versionNo!: number;
}
class ProductionStatementUpdateResponse {
  @ApiProperty({ description: 'Действующий расчёт: его передают в «Обновить»' })
  runId!: string;
  @ApiProperty() runVersionNo!: number;
  @ApiProperty() changedCount!: number;
  @ApiProperty({ description: 'На сколько изменится сумма к выплате' })
  difference!: string;
}
class ProductionStatementMismatchResponse {
  @ApiProperty() key!: string;
  @ApiProperty({
    enum: ['MISSING', 'DUPLICATE', 'AMOUNT'],
    description:
      'MISSING — начисления нет, DUPLICATE — оно уже в другой строке, AMOUNT — другая сумма',
  })
  reason!: 'MISSING' | 'DUPLICATE' | 'AMOUNT';
}

class ProductionStatementDiscrepancySummaryResponse {
  @ApiProperty() count!: number;
  @ApiProperty({ description: 'Строки, разницу которых пока не посчитать' })
  unresolvedCount!: number;
  @ApiProperty() difference!: string;
}
export class ProductionStatementResponse {
  @ApiProperty() id!: string;
  @ApiProperty() directionId!: string;
  @ApiProperty() directionName!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty({ enum: enumCodes('payrollStatementStatus') })
  status!: EnumCode<'payrollStatementStatus'>;
  @ApiProperty({ description: 'Действующая версия содержания' })
  revision!: number;
  @ApiProperty({ description: 'Номер изменения: его передают с решением' })
  version!: number;
  @ApiProperty({
    type: ProductionStatementRunResponse,
    description: 'Расчёт, из которого собрана версия',
  })
  run!: ProductionStatementRunResponse;
  @ApiProperty() composedAt!: string;
  @ApiProperty() composedByName!: string;
  @ApiProperty({
    type: ProductionStatementTotalsResponse,
    description: 'Итоги всей ведомости: фильтры списка их не меняют',
  })
  totals!: ProductionStatementTotalsResponse;
  @ApiProperty({
    description: 'false — данные изменились после того, как собрали версию',
  })
  isCurrent!: boolean;
  @ApiProperty({
    type: ProductionStatementUpdateResponse,
    nullable: true,
    description: 'Что даст обновление; null — обновлять нечего',
  })
  update!: ProductionStatementUpdateResponse | null;
  @ApiProperty({
    enum: STATEMENT_BLOCKERS,
    isArray: true,
    description: 'Почему ведомость нельзя отправить или утвердить',
  })
  blockers!: StatementBlocker[];
  @ApiProperty({
    type: ProductionStatementDiscrepancySummaryResponse,
    description:
      'Чем утверждённая ведомость отличается от новых данных; до утверждения — нули',
  })
  discrepancies!: ProductionStatementDiscrepancySummaryResponse;
  @ApiProperty({ type: [ProductionStatementMismatchResponse] })
  mismatches!: ProductionStatementMismatchResponse[];
  @ApiProperty({
    description: 'false — месяц ещё идёт: поздние работы станут расхождениями',
  })
  isMonthOver!: boolean;
  @ApiProperty({
    enum: STATEMENT_ACTIONS,
    isArray: true,
    description: 'Что этот пользователь может сделать сейчас',
  })
  allowedActions!: StatementAction[];
  @ApiProperty({
    description:
      'true — утвердить должен другой: в ведомости есть строка этого пользователя, а правила направления это запрещают',
  })
  isSelfApprovalForbidden!: boolean;
  @ApiProperty({ type: String, nullable: true }) approvedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) approvedAt!: string | null;
  @ApiProperty({ type: String, nullable: true }) closedByName!: string | null;
  @ApiProperty({ type: String, nullable: true }) closedAt!: string | null;
  @ApiProperty() updatedAt!: string;
}

export class ProductionStatementMonthResponse {
  @ApiProperty() directionId!: string;
  @ApiProperty({ example: '2027-01-01' }) month!: string;
  @ApiProperty({
    enum: enumCodes('accrualPeriodStatus'),
    description:
      'Прежнее подтверждение месяца по всей компании: с ним ведомость не формируют',
  })
  periodStatus!: EnumCode<'accrualPeriodStatus'>;
  @ApiProperty({
    type: ProductionPayrollRunResponse,
    nullable: true,
    description: 'Действующий расчёт месяца; null — месяц ещё не считали',
  })
  run!: ProductionPayrollRunResponse | null;
  @ApiProperty({ description: 'Можно сформировать первую версию' })
  canForm!: boolean;
  @ApiProperty({ type: ProductionStatementResponse, nullable: true })
  statement!: ProductionStatementResponse | null;
}

export class ProductionStatementVersionResponse {
  @ApiProperty() revision!: number;
  @ApiProperty({ type: ProductionStatementRunResponse })
  run!: ProductionStatementRunResponse;
  @ApiProperty({ type: ProductionStatementTotalsResponse })
  totals!: ProductionStatementTotalsResponse;
  @ApiProperty() composedByName!: string;
  @ApiProperty() composedAt!: string;
}
export class ProductionStatementEventResponse {
  @ApiProperty() id!: string;
  @ApiProperty() revision!: number;
  @ApiProperty({ enum: enumCodes('payrollStatementAction') })
  action!: EnumCode<'payrollStatementAction'>;
  @ApiProperty({ enum: enumCodes('payrollStatementStatus'), nullable: true })
  fromStatus!: EnumCode<'payrollStatementStatus'> | null;
  @ApiProperty({ enum: enumCodes('payrollStatementStatus') })
  toStatus!: EnumCode<'payrollStatementStatus'>;
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty() actorName!: string;
  @ApiProperty() createdAt!: string;
}

class ProductionStatementSumsResponse extends ProductionStatementAmountsResponse {
  @ApiProperty({ enum: RECIPIENT_TYPES }) recipientType!: RecipientType;
  @ApiProperty() salary!: string;
  @ApiProperty() projectRate!: string;
  @ApiProperty() pieces!: string;
  @ApiProperty() commission!: string;
  @ApiProperty() adjustments!: string;
  @ApiProperty() issueCount!: number;
  @ApiProperty() awaitingCount!: number;
  @ApiProperty() separateCount!: number;
}
export class ProductionStatementRecipientResponse extends ProductionStatementSumsResponse {
  @ApiProperty() employeeId!: string;
  @ApiProperty() employeeName!: string;
}
class ProductionStatementSelectionGroupResponse extends ProductionStatementSumsResponse {
  @ApiProperty() recipientCount!: number;
}
export class ProductionStatementSelectionResponse {
  @ApiProperty({ type: ProductionStatementSelectionGroupResponse })
  employees!: ProductionStatementSelectionGroupResponse;
  @ApiProperty({ type: ProductionStatementSelectionGroupResponse })
  partners!: ProductionStatementSelectionGroupResponse;
}
export class ProductionStatementOptionsResponse {
  @ApiProperty({ type: [PayrollLineProjectResponse] })
  projects!: PayrollLineProjectResponse[];
  @ApiProperty({ type: [PayrollLineRecipientResponse] })
  recipients!: PayrollLineRecipientResponse[];
}

class ProductionStatementCarryoverResponse {
  @ApiProperty({ description: 'Закрытая ведомость, которая передала остаток' })
  statementId!: string;
  @ApiProperty() sourceMonth!: string;
  @ApiProperty() targetMonth!: string;
  @ApiProperty({ description: 'Сумма на момент закрытия' }) amount!: string;
  @ApiProperty({
    description: 'false — сумма зависит от процента, её считает целевой месяц',
  })
  isAmountFixed!: boolean;
}
class ProductionStatementDirectionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}
export class ProductionStatementLineResponse extends PayrollLineCommonResponse {
  @ApiProperty({ enum: enumCodes('payrollStatementSection') })
  section!: EnumCode<'payrollStatementSection'>;
  @ApiProperty({
    example: '2027-01-01',
    description: 'Месяц, за который начислено: у поздней поправки он раньше',
  })
  workMonth!: string;
  @ApiProperty({
    type: ProductionStatementDirectionResponse,
    nullable: true,
    description: 'Чья ведомость учитывает эту строку',
  })
  salaryDirection!: ProductionStatementDirectionResponse | null;
  @ApiProperty({
    type: ProductionStatementCarryoverResponse,
    nullable: true,
    description: 'Перенос остатка; null — исходный месяц ещё не закрыт',
  })
  carryover!: ProductionStatementCarryoverResponse | null;
}

class ProductionStatementChangeSideResponse {
  @ApiProperty({ enum: enumCodes('payrollStatementSection') })
  section!: EnumCode<'payrollStatementSection'>;
  @ApiProperty({ enum: enumCodes('payrollLineState') })
  state!: EnumCode<'payrollLineState'>;
  @ApiProperty({ type: String, nullable: true }) amount!: string | null;
  @ApiProperty({ enum: enumCodes('accrualBlocker'), isArray: true })
  gaps!: EnumCode<'accrualBlocker'>[];
}
export class ProductionStatementChangeResponse {
  @ApiProperty() key!: string;
  @ApiProperty({ enum: enumCodes('accrualKind') })
  kind!: EnumCode<'accrualKind'>;
  @ApiProperty() workMonth!: string;
  @ApiProperty({ type: PayrollLineRecipientResponse })
  recipient!: PayrollLineRecipientResponse;
  @ApiProperty({ type: PayrollLineProjectResponse, nullable: true })
  project!: PayrollLineProjectResponse | null;
  @ApiProperty({
    type: ProductionStatementChangeSideResponse,
    nullable: true,
    description: 'null — строка появилась',
  })
  before!: ProductionStatementChangeSideResponse | null;
  @ApiProperty({
    type: ProductionStatementChangeSideResponse,
    nullable: true,
    description: 'null — строки больше нет',
  })
  after!: ProductionStatementChangeSideResponse | null;
  @ApiProperty({ description: 'Изменение суммы к выплате' })
  difference!: string;
}
