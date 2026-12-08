import { clientValues } from '../clients/schema';
import {
  finalProposalBody,
  finalProposalSchema,
  loseSchema,
  newDealSchema,
  newDealValues,
} from './schema';
import { canLoseAt, DEAL_STAGES, needsDirection, nextStage } from './stages';

describe('этапы воронки', () => {
  it('переход только на следующий этап; 1.9 ставит договорный модуль', () => {
    expect(nextStage('NEW_LEAD')).toBe('QUALIFICATION');
    expect(nextStage('FINAL_PROPOSAL')).toBe('CONTRACT_APPROVAL');
    expect(nextStage('CONTRACT_APPROVAL')).toBeNull();
    expect(nextStage('CONTRACT_SIGNED')).toBeNull();
  });

  it('отказ возможен на 1.1–1.7 и запрещён на 1.8–1.9', () => {
    const allowed = DEAL_STAGES.filter(canLoseAt);
    expect(allowed).toHaveLength(7);
    expect(canLoseAt('CONTRACT_APPROVAL')).toBe(false);
    expect(canLoseAt('CONTRACT_SIGNED')).toBe(false);
  });

  it('направление обязательно с расчёта проекта (1.4)', () => {
    expect(needsDirection('FIRST_CALL')).toBe(false);
    expect(needsDirection('PROJECT_CALCULATION')).toBe(true);
  });
});

describe('формы продаж', () => {
  it('отказ без причины или с комментарием из пробелов не проходит', () => {
    expect(
      loseSchema.safeParse({ reasonId: '', comment: 'Дорого' }).success,
    ).toBe(false);
    expect(
      loseSchema.safeParse({ reasonId: 'r', comment: '   ' }).success,
    ).toBe(false);
    expect(
      loseSchema.safeParse({ reasonId: 'r', comment: 'Дорого' }).success,
    ).toBe(true);
  });

  it('заявке нужен выбранный клиент или название нового', () => {
    const base = newDealValues(undefined);
    expect(newDealSchema.safeParse({ ...base, title: 'SMM' }).success).toBe(
      false,
    );
    expect(
      newDealSchema.safeParse({ ...base, title: 'SMM', clientId: 'c' }).success,
    ).toBe(true);
    const fresh = { ...base, title: 'SMM', clientMode: 'new' as const };
    const missing = newDealSchema.safeParse(fresh);
    expect(missing.error?.issues[0]?.path).toEqual(['client', 'name']);
    expect(
      newDealSchema.safeParse({
        ...fresh,
        client: { ...clientValues(null), name: 'ТОО Кофейня' },
      }).success,
    ).toBe(true);
  });

  it('финальное КП: подтверждение клиента и сумма больше нуля', () => {
    const value = { scope: 'SMM', amount: '450 000', confirmed: true };
    expect(finalProposalSchema.safeParse(value).success).toBe(true);
    expect(
      finalProposalSchema.safeParse({ ...value, confirmed: false }).success,
    ).toBe(false);
    expect(
      finalProposalSchema.safeParse({ ...value, amount: '0' }).success,
    ).toBe(false);
    expect(finalProposalBody(value).items[0]).toMatchObject({
      source: 'MANUAL',
      name: 'SMM',
      quantity: '1',
      unitPrice: '450000',
    });
  });
});
