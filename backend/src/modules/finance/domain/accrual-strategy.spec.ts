import {
  FixedAccrualStrategy,
  ProjectAccrualStrategy,
  MixedAccrualStrategy,
  UnitAccrualStrategy,
  ManualAccrualStrategy,
  type AccrualInput,
} from './accrual-strategy';
const input: AccrualInput = {
  employeeId: 'employee-a',
  accrualMonth: '2026-12-01',
  currency: 'KZT',
  fixedAmount: '150000',
  perProjectAmount: '10000',
  projectId: 'project-a',
};
describe('Стратегии схем оплаты', () => {
  it('оклад создаётся один раз за месяц и не получает проект из входа', () => {
    const [draft] = new FixedAccrualStrategy().calculate(input);
    expect(draft).toEqual({
      kind: 'SALARY',
      amount: '150000.00',
      currency: 'KZT',
      projectId: null,
      taskAcceptanceId: null,
      idempotencyKey: 'salary:employee-a:2026-12',
    });
  });
  it('проектная ставка отдельна от аналитической доли оклада', () => {
    expect(new ProjectAccrualStrategy().calculate(input)[0]).toMatchObject({
      kind: 'PROJECT_RATE',
      amount: '10000.00',
      projectId: 'project-a',
    });
  });
  it('смешанная схема выдаёт оклад и проектную выплату с разными ключами', () => {
    const result = new MixedAccrualStrategy().calculate(input);
    expect(result.map((r) => r.kind)).toEqual(['SALARY', 'PROJECT_RATE']);
    expect(new Set(result.map((r) => r.idempotencyKey)).size).toBe(2);
  });
  it('только принятые единицы создают PER_UNIT; повтор не меняет ключ', () => {
    const source = {
      ...input,
      unitRate: '100.01',
      acceptance: { id: 'acceptance-a', volume: '1.005' },
    };
    const strategy = new UnitAccrualStrategy();
    const result = strategy.calculate(source);
    expect(result[0]).toMatchObject({
      kind: 'PER_UNIT',
      amount: '100.51',
      idempotencyKey: 'acceptance:acceptance-a:PER_UNIT',
    });
    expect(
      strategy.calculate({ ...source, unitRate: '999' })[0]?.idempotencyKey,
    ).toBe(result[0]?.idempotencyKey);
  });
  it('ручная схема не генерирует фиктивное начисление', () => {
    expect(new ManualAccrualStrategy().calculate()).toEqual([]);
  });
  it.each(['2026-12-02', '2026-99-01', '2026-02-30', 'invalid'])(
    'не создаёт месячную выплату с датой %s',
    (accrualMonth) => {
      expect(() =>
        new FixedAccrualStrategy().calculate({ ...input, accrualMonth }),
      ).toThrow();
      expect(() =>
        new ProjectAccrualStrategy().calculate({ ...input, accrualMonth }),
      ).toThrow();
    },
  );
  it('без ставки или проекта не генерирует начисление', () => {
    expect(() =>
      new FixedAccrualStrategy().calculate({ ...input, fixedAmount: null }),
    ).toThrow();
    expect(() =>
      new ProjectAccrualStrategy().calculate({
        ...input,
        projectId: undefined,
      }),
    ).toThrow();
    expect(() => new UnitAccrualStrategy().calculate(input)).toThrow();
    expect(() =>
      new UnitAccrualStrategy().calculate({
        ...input,
        acceptance: { id: 'a', volume: '0' },
      }),
    ).toThrow();
    expect(() =>
      new UnitAccrualStrategy().calculate({
        ...input,
        projectId: undefined,
        acceptance: { id: 'a', volume: '1' },
      }),
    ).toThrow();
    expect(() =>
      new UnitAccrualStrategy().calculate({
        ...input,
        unitRate: undefined,
        acceptance: { id: 'a', volume: '1' },
      }),
    ).toThrow();
  });
});
