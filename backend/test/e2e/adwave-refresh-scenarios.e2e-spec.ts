import { PrismaClient } from '@prisma/client';
import { AdwavePayrollRefresher } from '../../src/modules/finance';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import {
  EIGHT,
  NOV,
  adwaveNovember,
  type Actor,
} from '../support/adwave-statements';
import { requiredEnv, withDatabase } from '../support/database-url';
import { dataOf } from '../support/http';
import { projectActor, signedProject } from '../support/projects';
import { Role } from '../support/roles';
import { salesActor } from '../support/sales';

interface Economics {
  actual: { fotTotal: string | null; fotKnown: string; reasons: string[] };
}
interface Part {
  employeeId: string;
  month: string;
  days: number;
  amount: string;
}

/**
 * Контрольные сценарии ТЗ 2.5–2.6 §8 целиком: передача проекта, гонка правки с
 * утверждением и независимость Qaitadan Production. Числа «Пифагора», A4 и ноября
 * проверяют unit-тесты расчёта (participation, control-run-a).
 */
describe('AdWave 2.5–2.6: контрольные сценарии', () => {
  let t: TestApp;
  let s: Awaited<ReturnType<typeof adwaveNovember>>;
  let periodId: string;
  let statementId: string;
  const drain = () => t.app.get(AdwavePayrollRefresher).drain();
  const economics = async () =>
    dataOf<Economics>(
      await s.ceo.get(`/finance/project-economics/${periodId}`).expect(200),
    );
  const parts = async () =>
    dataOf<{ items: Part[] }>(
      await s.ceo
        .get(
          `/finance/project-economics/${periodId}/breakdown?limit=50&kind=PART`,
        )
        .expect(200),
    ).items;
  const version = async (actor: Actor) =>
    (
      await t.prisma.adwaveQualityEvaluation.findFirst({
        where: { periodId, employeeId: actor.employee.id },
      })
    )?.version ?? 0;

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    s = await adwaveNovember(t);
    periodId = s.project.latestPeriod.id;
    statementId = dataOf<{ id: string }>(
      await s.financier
        .post('/adwave-payroll/statements', { month: NOV })
        .expect(201),
    ).id;
  });
  afterAll(async () => {
    await t.close();
  });

  it('передача с 19.11: дни делятся, нет оценки — ФОТ неполон, с оценкой расход прежний', async () => {
    const before = await economics();
    const next = await projectActor(t, Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: 'TARGETOLOGIST',
    });
    const source = await t.prisma.projectAssignment.findFirstOrThrow({
      where: { projectId: s.project.id, employeeId: s.target.employee.id },
    });
    await s.ops
      .post(`/project-assignments/${source.id}/transfer`, {
        version: source.version,
        employeeId: next.employee.id,
        validFrom: '2026-11-19',
        sharePercent: '100',
        comment: 'Перераспределение нагрузки',
        idempotencyKey: 'transfer-refresh',
      })
      .expect(200);
    await drain();
    const missing = await economics();
    expect(missing.actual.fotTotal).toBeNull();
    expect(missing.actual.reasons).toContain('LINES_NEED_REVIEW');

    await s.evaluate(next, 0).expect(200);
    await drain();
    expect((await economics()).actual.fotTotal).toBe(before.actual.fotTotal);
    const rows = (await parts()).filter((p) =>
      [s.target.employee.id, next.employee.id].includes(p.employeeId),
    );
    // 02.11–18.11 — 13 рабочих дней, затем 8 ноябрьских и 1 декабрьский
    expect(
      rows
        .filter((r) => Number(r.amount) > 0)
        .map((r) => [r.employeeId, r.month.slice(0, 7), r.days])
        .sort(),
    ).toEqual(
      [
        [s.target.employee.id, '2026-11', 13],
        [next.employee.id, '2026-11', 8],
        [next.employee.id, '2026-12', 1],
      ].sort(),
    );
  });

  it('расчёт до обновления системы: «Нужен пересчёт» подхватывает фоновая проверка', async () => {
    const month = new Date(NOV);
    const where = {
      directionId: t.directions.ADWAVE,
      month,
      status: { not: 'SUPERSEDED' as const },
    };
    const refresher = t.app.get(AdwavePayrollRefresher);
    const count = () =>
      t.prisma.adwavePayrollRun.count({
        where: { directionId: t.directions.ADWAVE, month },
      });
    // Хэш приложению менять запрещено (grants.sql): прежний расчёт готовит администратор
    const [{ name } = { name: '' }] = await t.prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    const admin = new PrismaClient({
      datasourceUrl: withDatabase(requiredEnv('TEST_ADMIN_DATABASE_URL'), name),
    });
    await admin.adwavePayrollRun.updateMany({
      where,
      data: { resultHash: null, staleAt: null },
    });
    const before = await count();
    await refresher.sweep();
    await drain();
    // Свежий прежний расчёт без повода не заменяется
    expect(await count()).toBe(before);
    await admin.adwavePayrollRun.updateMany({
      where,
      data: { staleAt: new Date('2026-12-01T08:00:00Z') },
    });
    await admin.$disconnect();
    await refresher.sweep();
    await drain();
    expect(await count()).toBe(before + 1);
    expect(
      await t.prisma.adwavePayrollRun.findFirstOrThrow({ where }),
    ).toMatchObject({ staleAt: null });
  });

  it('правка и утверждение одновременно: либо утверждено прежнее, либо снято с проверки', async () => {
    const draft = await s.statement(statementId);
    await s.financier
      .post(`/adwave-payroll/statements/${statementId}/submit`, {
        revision: draft.revision,
      })
      .expect(200);
    const [edit, approve] = await Promise.all([
      s.evaluate(s.target, await version(s.target), EIGHT),
      s.approver.post(`/adwave-payroll/statements/${statementId}/approve`, {
        revision: draft.revision,
        idempotencyKey: 'race',
      }),
    ]);
    expect(edit.status).toBe(200);
    await drain();
    const after = await s.statement(statementId);
    if (approve.status === 200) {
      expect(after).toMatchObject({
        status: 'APPROVED',
        revision: draft.revision,
        totals: draft.totals,
      });
      const { rows } = dataOf<{ rows: { employeeId: string }[] }>(
        await s.financier
          .get(`/adwave-payroll/statements/${statementId}/discrepancies`)
          .expect(200),
      );
      expect(rows.map((r) => r.employeeId)).toEqual([s.target.employee.id]);
    } else {
      expect(approve.status).toBe(409);
      expect(after).toMatchObject({
        status: 'DRAFT',
        revision: draft.revision + 1,
        needsRecalculation: false,
      });
    }
  });

  it('Qaitadan Production: ни заданий, ни расчётов AdWave; его начисления не меняются', async () => {
    const accruals = await t.prisma.accrual.count();
    const accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    await signedProject(t, s.ops, accountant);
    await drain();
    const adwave = { not: t.directions.ADWAVE };
    expect(
      await t.prisma.adwavePayrollRun.count({ where: { directionId: adwave } }),
    ).toBe(0);
    expect(
      await t.prisma.adwavePayrollRefresh.count({
        where: { directionId: adwave },
      }),
    ).toBe(0);
    expect(await t.prisma.accrual.count()).toBe(accruals);
  });
});
