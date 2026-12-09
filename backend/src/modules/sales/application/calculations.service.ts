import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P } from '../../../access/policy';
import { AuditWriter } from '../../../platform/audit/audit-writer';
import { DomainError } from '../../../platform/errors/domain-error';
import { Clock } from '../../../platform/time/clock';
import {
  businessDateToUtc,
  toBusinessDate,
} from '../../../platform/time/business-date';
import {
  calculateProject,
  type CalculationLine,
  type CalculationProblem,
  type CalculationTotals,
  type FinancialProfile,
} from '../../finance';
import { assertCalculable } from '../domain/deal-policy';
import {
  type CalculationFields,
  type CalculationInputs,
  type CalculationRecord,
  CalculationStore,
} from './calculation.store';
import { DealRepository } from './deal.repository';
import type { DealRecord } from './sales.types';

export interface CalculationResult {
  readonly complete: boolean;
  readonly problems: readonly CalculationProblem[];
  readonly negativeMargin: boolean;
  readonly totals: CalculationTotals | null;
  readonly lines: readonly Omit<CalculationLine, 'scheme'>[];
  readonly profile: FinancialProfile | null;
  readonly calculatedAt: Date | null;
}
export interface CalculationView extends Omit<CalculationRecord, 'snapshot'> {
  readonly number: number;
  readonly roleNames: ReadonlyMap<string, string>;
  readonly result: CalculationResult;
}

/**
 * Калькулятор проекта (ТЗ Developer 2, этап 1.4). Итоги считает только сервер; черновик
 * пересчитывается по действующим ставкам, зафиксированная версия читается из снимка.
 */
@Injectable()
export class CalculationsService {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly deals: DealRepository,
    private readonly store: CalculationStore,
    private readonly audit: AuditWriter,
    private readonly clock: Clock,
  ) {}

  async context(access: AccessContext, dealId: string) {
    const deal = await this.deals.get(access, dealId, P.DEAL_FINANCE_READ);
    const on = this.today();
    const [roles, rates, profile] = await Promise.all([
      this.store.roles(),
      this.store.rates(deal.directionId, on),
      this.store.profile(on),
    ]);
    return {
      editable: this.editable(access, deal),
      profileAvailable: profile !== null,
      roles: roles.map((role) => {
        const cards = rates.get(role.id) ?? [];
        return {
          ...role,
          scheme: cards.length === 1 ? (cards[0]?.scheme ?? null) : null,
          rateStatus:
            cards.length === 0
              ? 'MISSING'
              : cards.length > 1
                ? 'AMBIGUOUS'
                : 'OK',
        } as const;
      }),
    };
  }
  async preview(
    access: AccessContext,
    dealId: string,
    fields: CalculationFields,
  ) {
    const deal = await this.deals.get(access, dealId, P.DEAL_FINANCE_READ);
    const inputs = await this.inputs(deal, fields);
    return {
      result: await this.evaluate(deal, inputs),
      roleNames: await this.roleNames([inputs]),
    };
  }
  async list(access: AccessContext, dealId: string) {
    const deal = await this.deals.get(access, dealId, P.DEAL_FINANCE_READ);
    return this.views(deal, await this.store.list(dealId));
  }
  async get(access: AccessContext, id: string) {
    const { dealId } = await this.store.get(id);
    const deal = await this.deals.get(access, dealId, P.DEAL_FINANCE_READ);
    return this.view(deal, id);
  }
  create(access: AccessContext, dealId: string, fields: CalculationFields) {
    return this.txHost.withTransaction(async () => {
      await this.deals.claim(access, dealId, P.DEAL_WRITE);
      const deal = await this.writable(access, dealId);
      const created = await this.store.create(
        dealId,
        access.userId,
        await this.inputs(deal, fields),
      );
      await this.record(null, created);
      return this.view(deal, created.id);
    });
  }
  async update(
    access: AccessContext,
    id: string,
    version: number,
    fields: CalculationFields,
  ) {
    return this.change(access, id, version, async (deal, before) => {
      const inputs = await this.inputs(deal, fields, before.inputs);
      return this.store.replace(id, access.userId, inputs);
    });
  }
  /** Фиксация: снимок параметров и итогов; прежняя зафиксированная версия заменяется. */
  async fix(access: AccessContext, id: string, version: number) {
    return this.change(access, id, version, async (deal, before) => {
      const sources = await this.sources(deal);
      const result = calculateProject({
        price: before.inputs.price,
        servicesCount: before.inputs.services.length,
        profile: sources.profile?.profile ?? null,
        resources: before.inputs.resources,
        ratesByRole: sources.rates,
      });
      if (!result.complete || !result.totals || !sources.profile)
        throw new DomainError('CALCULATION_INCOMPLETE');
      return this.store.fix(before, access.userId, {
        parameterSetId: sources.profile.id,
        profile: sources.profile.profile,
        totals: result.totals,
        lines: result.lines,
        calculatedAt: this.clock.now(),
      });
    });
  }

  private async change(
    access: AccessContext,
    id: string,
    version: number,
    apply: (
      deal: DealRecord,
      before: CalculationRecord,
    ) => Promise<CalculationRecord>,
  ) {
    const { dealId } = await this.store.get(id);
    return this.txHost.withTransaction(async () => {
      // Порядок блокировок как у КП: сделка → версия.
      await this.deals.claim(access, dealId, P.DEAL_WRITE);
      await this.store.claim(id, version);
      const deal = await this.writable(access, dealId);
      const before = await this.store.get(id);
      if (before.status !== 'DRAFT') throw new DomainError('PROPOSAL_LOCKED');
      const after = await apply(deal, before);
      await this.record(before, after);
      return this.view(deal, id);
    });
  }
  private async writable(access: AccessContext, dealId: string) {
    const deal = await this.deals.get(access, dealId, P.DEAL_WRITE);
    // Итоги расчёта — маржа: менять расчёт может только тот, кто её видит.
    await this.deals.get(access, dealId, P.DEAL_FINANCE_READ);
    assertCalculable(deal);
    return deal;
  }
  private editable(access: AccessContext, deal: DealRecord) {
    const own = { RESPONSIBLE: deal.responsibleUserId === access.userId };
    try {
      assertCalculable(deal);
    } catch {
      return false;
    }
    return access.allows(P.DEAL_WRITE, deal.directionId, own);
  }
  private async inputs(
    deal: DealRecord,
    fields: CalculationFields,
    before?: CalculationInputs,
  ): Promise<CalculationInputs> {
    const roleIds = [...new Set(fields.resources.map((r) => r.projectRoleId))];
    const roles = await this.store.roles(roleIds);
    if (roles.length !== roleIds.length) throw new DomainError('NOT_FOUND');
    return {
      price: fields.price ?? null,
      services: await this.store.resolveServices(
        deal.directionId,
        fields.services,
        before,
      ),
      resources: fields.resources,
    };
  }
  private async sources(deal: DealRecord) {
    const on = this.today();
    const [rates, profile] = await Promise.all([
      this.store.rates(deal.directionId, on),
      this.store.profile(on),
    ]);
    return { rates, profile };
  }
  private async evaluate(
    deal: DealRecord,
    inputs: CalculationInputs,
  ): Promise<CalculationResult> {
    const { rates, profile } = await this.sources(deal);
    const result = calculateProject({
      price: inputs.price,
      servicesCount: inputs.services.length,
      profile: profile?.profile ?? null,
      resources: inputs.resources,
      ratesByRole: rates,
    });
    return {
      ...result,
      profile: profile?.profile ?? null,
      calculatedAt: null,
    };
  }
  private async views(deal: DealRecord, records: readonly CalculationRecord[]) {
    const ordered = [...records].sort((a, b) => a.versionNo - b.versionNo);
    const names = await this.roleNames(ordered.map((r) => r.inputs));
    const views = await Promise.all(
      ordered.map(async (record, index): Promise<CalculationView> => {
        const { snapshot, ...rest } = record;
        return {
          ...rest,
          number: index + 1,
          roleNames: names,
          result: snapshot
            ? {
                complete: true,
                problems: [],
                negativeMargin: snapshot.totals.margin.startsWith('-'),
                totals: snapshot.totals,
                lines: snapshot.lines,
                profile: snapshot.profile,
                calculatedAt: snapshot.calculatedAt,
              }
            : await this.evaluate(deal, record.inputs),
        };
      }),
    );
    return views.reverse();
  }
  private async view(deal: DealRecord, id: string) {
    const views = await this.views(deal, await this.store.list(deal.id));
    const found = views.find((v) => v.id === id);
    if (!found) throw new DomainError('NOT_FOUND');
    return found;
  }
  private async roleNames(inputs: readonly CalculationInputs[]) {
    const ids = [
      ...new Set(
        inputs.flatMap((i) => i.resources.map((r) => r.projectRoleId)),
      ),
    ];
    const roles = ids.length ? await this.store.roles(ids) : [];
    return new Map(roles.map((r) => [r.id, r.name]));
  }
  private today() {
    return businessDateToUtc(toBusinessDate(this.clock.now()));
  }
  /** В журнал — состав и цена, без ставок, окладов и маржи. */
  private record(before: CalculationRecord | null, after: CalculationRecord) {
    const brief = (r: CalculationRecord) => ({
      dealId: r.dealId,
      versionNo: r.versionNo,
      status: r.status,
      price: r.inputs.price,
      serviceIds: r.inputs.services.map((s) => s.serviceId),
      resources: r.inputs.resources.map(
        (x) =>
          `${x.projectRoleId}×${x.quantity}${x.participates ? '' : ' (исключён)'}`,
      ),
    });
    return this.audit.recordChange({
      entityType: 'Calculation',
      entityId: after.id,
      before: before && brief(before),
      after: brief(after),
    });
  }
}
