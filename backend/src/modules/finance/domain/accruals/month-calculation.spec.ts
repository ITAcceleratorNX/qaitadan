import { calculateMonth, type MonthSources } from './month-calculation';
import { previewMonth, previewSummary } from './month-preview';

const sources: MonthSources = {
  month: '2027-02-01',
  salaries: [
    {
      employeeId: 'e1',
      terms: [
        {
          id: 'salary',
          currency: 'KZT',
          fixedAmount: '300000.00',
          validFrom: '2026-01-01',
          validTo: null,
        },
      ],
    },
  ],
  assignments: ['p1', 'p2'].map((projectId) => ({
    id: `a-${projectId}`,
    employeeId: 'e1',
    projectId,
    validFrom: '2027-02-01',
    validTo: null,
    term: {
      id: 'salary',
      scheme: 'FIXED_PLUS_PER_PROJECT' as const,
      currency: 'KZT',
      fixedAmount: '300000.00',
      perProjectAmount: '70000.00',
      rateBasis: 'CONTRACT_PERIOD' as const,
      payPercentSource: 'NOT_APPLIED' as const,
    },
    termsChanged: false,
    segmentFrom: '2027-02-01',
    periods: [
      { id: `${projectId}-1`, startsOn: '2027-02-01', endsOn: '2027-04-30' },
    ],
  })),
};

describe('Расчёт месяца: оклады и проектные ставки', () => {
  it('ТЗ §5: оклад 300 000 одной строкой и две ставки по 70 000 с привязкой к периоду', () => {
    const lines = calculateMonth(sources);
    expect(
      lines.map((l) => [
        l.line.idempotencyKey,
        l.line.amount,
        l.projectPeriodId,
        l.assignmentId,
      ]),
    ).toEqual([
      ['salary:e1:2027-02', '300000.00', null, null],
      ['project:a-p1:2027-02', '70000.00', 'p1-1', 'a-p1'],
      ['project:a-p2:2027-02', '70000.00', 'p2-1', 'a-p2'],
    ]);
  });

  it('без договорного периода в месяце ставки нет; пролонгация в середине месяца — одна строка на новый период', () => {
    const [assignment] = sources.assignments;
    if (!assignment) throw new Error('No assignment');
    const lines = calculateMonth({
      ...sources,
      salaries: [],
      assignments: [
        { ...assignment, periods: [] },
        {
          ...assignment,
          id: 'a-chain',
          validFrom: '2026-11-15',
          periods: [
            { id: 'old', startsOn: '2026-11-15', endsOn: '2027-02-14' },
            { id: 'new', startsOn: '2027-02-15', endsOn: '2027-05-14' },
          ],
        },
      ],
    });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      projectPeriodId: 'new',
      // 70 000 × 10/21 (хвост старого отрезка) + 70 000 × 10/20 (начало нового)
      line: { status: 'DRAFT', amount: '68333.33' },
    });
  });

  it('замена в середине месяца: каждый получает за свои дни, вместе — ставка', () => {
    const [assignment] = sources.assignments;
    if (!assignment) throw new Error('No assignment');
    const lines = calculateMonth({
      ...sources,
      salaries: [],
      assignments: [
        { ...assignment, id: 'old', validTo: '2027-02-10' },
        { ...assignment, id: 'new', validFrom: '2027-02-10' },
      ],
    });
    // 7 и 13 рабочих дней из 20
    expect(lines.map((l) => l.line.amount)).toEqual(['24500.00', '45500.00']);
  });
});

describe('Предпросмотр месяца', () => {
  const lines = calculateMonth(sources);
  const stored = (key: string, status: string, amount: string | null) => ({
    id: key,
    idempotencyKey: key,
    kind: 'SALARY',
    employeeId: 'e1',
    status,
    amount,
    blockerCode: null,
    version: 1,
  });

  it('новые, без изменений, пересчитанные, расходящиеся с утверждёнными и лишние черновики', () => {
    const items = previewMonth(lines, [
      stored('salary:e1:2027-02', 'APPROVED', '250000.00'),
      stored('project:a-p1:2027-02', 'DRAFT', '70000.00'),
      stored('project:gone:2027-02', 'NEEDS_REVIEW', null),
      stored('project:old:2027-02', 'APPROVED', '1.00'),
    ]);
    expect(items.map((i) => [i.idempotencyKey, i.outcome])).toEqual([
      ['salary:e1:2027-02', 'DIVERGES'],
      ['project:a-p1:2027-02', 'UNCHANGED'],
      ['project:a-p2:2027-02', 'NEW'],
      ['project:gone:2027-02', 'STALE'],
    ]);
    expect(previewSummary(items)).toEqual({
      new: 1,
      changed: 0,
      unchanged: 1,
      diverges: 1,
      stale: 1,
      blocked: 0,
    });
  });

  it('черновик с другой суммой пересчитывается; отменённая строка с тем же ключом создаётся заново', () => {
    const items = previewMonth(lines, [
      stored('project:a-p1:2027-02', 'DRAFT', '1.00'),
      stored('project:a-p2:2027-02', 'CANCELLED', '70000.00'),
    ]);
    expect(items.map((i) => i.outcome)).toEqual(['NEW', 'CHANGED', 'NEW']);
  });
});
