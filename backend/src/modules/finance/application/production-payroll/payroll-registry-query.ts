import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import {
  type AccessContext,
  P,
  type Permission,
} from '../../../../access/policy';
import type { PageRequest } from '../../../../platform/http/page';
import { MoneyDecimal } from '../../../../platform/money/money';
import { utcToBusinessDate } from '../../../../platform/time/business-date';
import { lineBasis, lineDivergence } from '../../domain/production-payroll';
import {
  PayrollRegistry,
  type RecipientType,
  type RegistryFilter,
  type RegistryLine,
  type RegistryTotals,
} from './payroll-registry';
import { accessibleRun } from './payroll-runs-query';

export type RegistryPage = RegistryFilter & PageRequest;

const difference = (after: string, before: string) =>
  new MoneyDecimal(after).minus(before).toFixed(2);
const noTotals = (recipientType: RecipientType): RegistryTotals => ({
  recipientType,
  recipientCount: 0,
  salary: '0.00',
  projectRate: '0.00',
  pieces: '0.00',
  commission: '0.00',
  adjustments: '0.00',
  variable: '0.00',
  total: '0.00',
  calculated: 0,
  needsClarification: 0,
  awaitingEvent: 0,
  notApplicable: 0,
  diverging: 0,
});

/**
 * Реестр версии расчёта (ТЗ 3.2 §6–7). Суммы получателей видит тот, у кого есть право на
 * начисления всего направления; основания, условия и причины — с отдельным правом.
 */
@Injectable()
export class PayrollRegistryQuery {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly registry: PayrollRegistry,
  ) {}

  async recipients(
    access: AccessContext,
    runId: string,
    { page, limit, ...filter }: RegistryPage,
  ) {
    const run = await this.run(access, P.ACCRUAL_READ, runId);
    const found = await this.registry.recipients(run, filter, { page, limit });
    return {
      ...found,
      items: found.items.map((row) => ({
        ...row,
        isComplete: row.needsClarification === 0,
      })),
    };
  }

  async totals(access: AccessContext, runId: string, filter: RegistryFilter) {
    const run = await this.run(access, P.ACCRUAL_READ, runId);
    // Отбор по состоянию меняется вместе с суммой: прежний итог с ним не сравнить
    const comparable = !filter.state && !filter.diverges;
    const [groups, previousTotal] = await Promise.all([
      this.registry.totals(run, filter),
      comparable ? this.registry.previousTotal(run, filter) : null,
    ]);
    const group = (type: RecipientType) =>
      groups.find((item) => item.recipientType === type) ?? noTotals(type);
    const [employees, partners] = [group('EMPLOYEE'), group('PARTNER')];
    const count = (pick: (item: RegistryTotals) => number) =>
      pick(employees) + pick(partners);
    const total = new MoneyDecimal(employees.total)
      .plus(partners.total)
      .toFixed(2);
    const needsClarification = count((item) => item.needsClarification);
    const awaitingEvent = count((item) => item.awaitingEvent);
    const notApplicable = count((item) => item.notApplicable);
    return {
      runId: run.id,
      month: run.month,
      versionNo: run.versionNo,
      isCurrent: run.isCurrent,
      isComplete: needsClarification === 0,
      employees,
      partners,
      total,
      previousTotal,
      change: previousTotal === null ? null : difference(total, previousTotal),
      excluded: needsClarification + awaitingEvent + notApplicable,
      needsClarification,
      awaitingEvent,
      notApplicable,
      diverging: count((item) => item.diverging),
    };
  }

  async options(access: AccessContext, runId: string) {
    return this.registry.options(await this.run(access, P.ACCRUAL_READ, runId));
  }

  /** Расшифровка. `removed` — строки прежней версии, которых в этой уже нет. */
  async lines(
    access: AccessContext,
    runId: string,
    { page, limit, removed, ...filter }: RegistryPage & { removed?: boolean },
  ) {
    const run = await this.run(access, P.ACCRUAL_BASIS_READ, runId);
    const request = { page, limit };
    const found = await (removed
      ? this.registry.removedLines(run, filter, request)
      : this.registry.lines(run, filter, request));
    const links = linksFor(access, run.directionId);
    return {
      ...found,
      items: found.items.map((line) => presentLine(line, links)),
    };
  }

  private async run(access: AccessContext, permission: Permission, id: string) {
    const run = await accessibleRun(this.txHost.tx, access, permission, id);
    return {
      id: run.id,
      directionId: run.directionId,
      month: utcToBusinessDate(run.month),
      versionNo: run.versionNo,
      isCurrent: run.status === 'ACTIVE',
    };
  }
}

/** Куда этому пользователю можно перейти из строки: ссылка на закрытую карточку не нужна. */
export const linksFor = (access: AccessContext, directionId: string) => ({
  project: access.allows(P.PROJECT_READ, directionId, {}),
  task: access.allows(P.TASK_READ, directionId, {}),
  terms: access.allows(P.COMPENSATION_READ, null, {}),
});

export const lineLinks = (
  line: Pick<RegistryLine, 'project' | 'task' | 'recipient'>,
  links: ReturnType<typeof linksFor>,
) => ({
  projectId: links.project ? (line.project?.id ?? null) : null,
  taskId: links.task ? (line.task?.id ?? null) : null,
  termsEmployeeId: links.terms ? line.recipient.id : null,
});

function presentLine(
  { details, previous, ...line }: RegistryLine,
  links: ReturnType<typeof linksFor>,
) {
  return {
    ...line,
    basis: lineBasis(line.kind, details),
    divergence: lineDivergence(details),
    previous,
    change:
      line.amount !== null && previous?.amount != null
        ? difference(line.amount, previous.amount)
        : null,
    links: lineLinks(line, links),
  };
}
