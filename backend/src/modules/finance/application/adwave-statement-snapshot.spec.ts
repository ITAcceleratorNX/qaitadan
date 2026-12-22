import { strFromU8, unzipSync } from 'fflate';
import {
  DEC,
  NOV,
  runA,
  sum,
} from '../../../../test/support/adwave-control-november';
import { MoneyDecimal } from '../../../platform/money/money';
import { buildXlsx } from '../../../platform/files/xlsx';
import { statementSheets } from './adwave-statement-export';
import {
  summarizeMonth,
  toTenge,
  type Adjustment,
  type EmployeeMonth,
  type OpeningBalance,
} from '../domain/adwave-payroll';
import {
  diffSnapshots,
  plannedCarryovers,
  snapshotTotals,
  totalsMismatch,
  type SnapshotEmployee,
  type StatementSnapshot,
} from '../domain/adwave-statement/snapshot';

/** Снимок из свода сотрудников 2.2: имена — коды, проекты — названия периодов. */
function snapshotOf(
  month: string,
  summaries: readonly EmployeeMonth[],
): StatementSnapshot {
  const employees: SnapshotEmployee[] = summaries.map((s) => ({
    employeeId: s.employeeId,
    employeeName: s.employeeId,
    newParts: s.newParts,
    incoming: s.incoming,
    openingBalance: s.openingBalance,
    salary: s.salary?.amount ?? '0',
    salaryProjectCount: s.salary ? s.salary.projectIds.length : null,
    penalties: s.penalties,
    adjustments: s.adjustments,
    monthTotal: s.monthTotal,
    preliminary: s.preliminary,
    future: s.future,
    complete: true,
    issueCodes: [],
    items: [...new Set(s.parts.map((p) => p.assignmentId))].map((id) => {
      const own = s.parts.filter((p) => p.assignmentId === id);
      const first = own[0];
      return {
        periodId: first?.periodId ?? id,
        assignmentId: id,
        projectId: first?.projectId ?? id,
        projectName: first?.projectId ?? id,
        projectRoleId: first?.roleCode ?? 'role',
        roleCode: first?.roleCode ?? 'TARGETOLOGIST',
        roleName: first?.roleCode === 'TEAM_LEAD' ? 'Тимлид' : 'Таргетолог',
        periodStartsOn: first?.periodStartsOn ?? month,
        periodEndsOn: first?.to ?? month,
        fullAmount: first?.fullAmount ?? '0',
        rateGrade: null,
        sharePercent: '100',
        validFrom: first?.periodStartsOn ?? month,
        lastDay: null,
        zeroReason: null,
        components: [],
        issueCodes: [],
        parts: own.map((p) => ({
          month: p.month,
          from: p.from,
          to: p.to,
          days: p.days,
          periodDays: p.periodDays,
          sharePercent: p.sharePercent,
          amount: p.amount,
        })),
      };
    }),
    adjustmentRows: [],
  }));
  return {
    month,
    directionId: 'adwave',
    directionName: 'Adwave',
    run: {
      id: 'run',
      calculatedOn: '2026-12-02',
      rulesVersion: 'test',
      inputHash: 'hash',
      status: 'DRAFT',
    },
    employees,
    issues: [],
  };
}

/** Строки листа XLSX: значения ячеек по порядку. */
function sheetRows(xlsx: Uint8Array, index: number) {
  const xml = strFromU8(
    unzipSync(xlsx)[`xl/worksheets/sheet${index}.xml`] ?? new Uint8Array(),
  );
  return [...xml.matchAll(/<row r="\d+">(.*?)<\/row>/g)].map((row) =>
    [
      ...(row[1] ?? '').matchAll(/<c r="[A-Z]+\d+"[^>]*?(?:\/>|>(.*?)<\/c>)/g),
    ].map((c) => (c[1] ?? '').replace(/<[^>]+>/g, '')),
  );
}

describe('Ведомость AdWave: снимок, переносы и сверка', () => {
  const novemberParts = runA().flatMap((r) => r.split.parts);

  it('DR.ZUB: 70 000 ₸ — 66 818 ₸ в ноябре, перенос на декабрь 3 182 ₸ один раз', () => {
    const drzub = novemberParts.filter((p) => p.periodId === 'DR.ZUB');
    const snapshot = snapshotOf(
      NOV,
      summarizeMonth({
        month: NOV,
        parts: drzub,
        salaries: [],
        adjustments: [],
        openingBalances: [],
      }),
    );
    const t4 = snapshot.employees.find((e) => e.employeeId === 'T4');
    expect(toTenge(t4?.newParts ?? '0')).toBe('66818');
    const planned = plannedCarryovers(snapshot).filter(
      (c) => c.employeeId === 'T4',
    );
    expect(planned).toHaveLength(1);
    expect(planned[0]).toMatchObject({ targetMonth: DEC });
    expect(toTenge(planned[0]?.part.amount ?? '0')).toBe('3182');
  });

  it('переносятся только части периодов, начатых в закрываемом месяце', () => {
    const december = summarizeMonth({
      month: DEC,
      parts: novemberParts,
      salaries: [],
      adjustments: [],
      openingBalances: [],
    });
    // В декабре ноябрьские периоды — входящий остаток, их уже перенёс ноябрь
    expect(plannedCarryovers(snapshotOf(DEC, december))).toEqual([]);
  });

  describe('набор А: исторический ноябрь (ТЗ 2.3–2.4 §7)', () => {
    // Оклады в исторической ведомости: Л1 — 330 000 ₸, Л2 — 250 000 ₸
    const salaries = [
      { employeeId: 'L1', amount: '330000' },
      { employeeId: 'L2', amount: '250000' },
    ].map(({ employeeId, amount }) => ({
      employeeId,
      tiers: [{ lower: 1, upper: null, amount }],
      projectIds: [`${employeeId}-projects`],
    }));
    // §12: поправки ноября и итог «На декабрь» по ролям; входящий остаток октября —
    // «К выплате» минус «Ноябрь»
    const TABLE: [string, string, number, number][] = [
      ['L1', '-79415', 186393, 173547],
      ['L2', '-57730', 44227, 0],
      ['T2', '0', 97015, 90000],
      ['T4', '-35000', 99576, 51904],
      ['L3', '90460', 0, 116667],
      ['T3', '-304974', 37471, 189096],
      ['T1', '0', 98600, 169714],
      ['T5', '11857', 14000, 0],
      ['T7', '31616', 129161, 0],
      ['T6', '-23872', 77210, 0],
    ];
    const decemberParts = (code: string) =>
      sum(
        novemberParts.filter((p) => p.employeeId === code && p.month === DEC),
      );
    const adjustments: Adjustment[] = TABLE.flatMap(([code, nov, dec]) => {
      const toDecember = new MoneyDecimal(dec).minus(
        toTenge(decemberParts(code)),
      );
      return [
        ...(nov === '0'
          ? []
          : [
              {
                id: `${code}-nov`,
                employeeId: code,
                targetMonth: NOV,
                kind: 'ADJUSTMENT' as const,
                amount: nov,
              },
            ]),
        ...(toDecember.isZero()
          ? []
          : [
              {
                id: `${code}-dec`,
                employeeId: code,
                targetMonth: DEC,
                kind: 'ADJUSTMENT' as const,
                amount: toDecember.toString(),
              },
            ]),
      ];
    });
    const openingBalances: OpeningBalance[] = TABLE.filter(
      ([, , , incoming]) => incoming > 0,
    ).map(([code, , , incoming]) => ({
      employeeId: code,
      month: NOV,
      amount: String(incoming),
    }));
    const snapshot = snapshotOf(
      NOV,
      summarizeMonth({
        month: NOV,
        parts: novemberParts,
        salaries,
        adjustments,
        openingBalances,
      }),
    );
    const totals = snapshotTotals(snapshot);

    it('части 1 469 879, оклады 580 000, поправки −367 058, итог ноября 1 682 821 ₸', () => {
      expect(totals).toMatchObject({
        newParts: '1469879',
        salaries: '580000',
        adjustments: '-367058',
        monthTotal: '1682821',
      });
    });

    it('на декабрь 783 655 ₸; к выплате 2 473 750 ₸ — с точностью округления источника', () => {
      // Источник даёт строки по ролям, округлённые до тенге: разница итога — не больше 2 ₸
      const close = (value: string, expected: number) =>
        Math.abs(new MoneyDecimal(value).minus(expected).toNumber()) <= 2;
      expect(totals.future).toBe('783655');
      // Входящий остаток октября восстановлен из округлённых строк: 2 473 749 ₸ против 2 473 750 ₸
      expect([totals.preliminary, close(totals.preliminary, 2473750)]).toEqual([
        totals.preliminary,
        true,
      ]);
    });

    it('Excel совпадает с CRM по каждой строке и в итогах', () => {
      const xlsx = buildXlsx(
        statementSheets(snapshot, {
          revision: 3,
          statusLabel: 'Итоговая ведомость',
          preparedAt: '2026-12-02T08:00:00.000Z',
        }),
      );
      const rows = sheetRows(xlsx, 1);
      const header = rows.findIndex((r) => r[0] === 'Период');
      const body = rows.slice(header + 1);
      expect(body).toHaveLength(snapshot.employees.length + 1);
      for (const employee of snapshot.employees) {
        const row = body.find((r) => r[5] === employee.employeeId);
        expect([employee.employeeId, row?.[11]]).toEqual([
          employee.employeeId,
          toTenge(employee.preliminary),
        ]);
      }
      const last = body.at(-1);
      expect(last?.slice(6, 13)).toEqual([
        totals.newParts,
        totals.salaries,
        totals.penalties,
        totals.adjustments,
        totals.incoming,
        totals.preliminary,
        totals.future,
      ]);
      // Переносы: одна часть — одна строка, будущий остаток в текущую выплату не входит
      const carry = sheetRows(xlsx, 3);
      const planned = plannedCarryovers(snapshot);
      expect(
        carry.length - (carry.findIndex((r) => r[0] === 'Исходный месяц') + 1),
      ).toBe(planned.length);
    });
  });

  it('итог версии сверяется с точными данными запуска', () => {
    const snapshot = snapshotOf(
      NOV,
      summarizeMonth({
        month: NOV,
        parts: novemberParts,
        salaries: [],
        adjustments: [],
        openingBalances: [],
      }),
    );
    const own = snapshotTotals(snapshot);
    expect(totalsMismatch(snapshot, own)).toEqual([]);
    expect(
      totalsMismatch(snapshot, { ...own, preliminary: '1469880' }),
    ).toEqual([{ field: 'preliminary', statement: '1469879', run: '1469880' }]);
  });

  it('изменения версии: старая и новая сумма, разница; добавленные и исключённые строки', () => {
    const build = (parts: typeof novemberParts) =>
      snapshotOf(
        NOV,
        summarizeMonth({
          month: NOV,
          parts,
          salaries: [],
          adjustments: [],
          openingBalances: [],
        }),
      );
    const before = build(novemberParts.filter((p) => p.employeeId !== 'T6'));
    const after = build(novemberParts.filter((p) => p.employeeId !== 'T5'));
    const diff = diffSnapshots(before, after);
    expect(diff.rows.map((r) => [r.employeeId, r.change])).toEqual([
      ['T5', 'REMOVED'],
      ['T6', 'ADDED'],
    ]);
    expect(diff.rows.find((r) => r.employeeId === 'T6')).toMatchObject({
      before: null,
      after: '52364',
      delta: '52364',
    });
    expect(diff.delta).toBe(
      toTenge(new MoneyDecimal(diff.totalAfter).minus(diff.totalBefore)),
    );
    expect(diffSnapshots(after, after).rows).toEqual([]);
  });
});
