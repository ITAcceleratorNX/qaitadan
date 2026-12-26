import { Role } from '../support/roles';
import { type TestApp, createTestApp } from '../support/app';
import {
  calculationSetup,
  fixedCalculation,
  sentIndividual,
} from '../support/calculations';
import { createDeal, createService } from '../support/factories';
import { dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';

type Totals = Record<string, string | null>;
type Result = {
  complete: boolean;
  problems: { code: string; roleName: string | null }[];
  negativeMargin: boolean;
  totals: Totals | null;
  lines: {
    roleName: string;
    lineTotal: string | null;
    salary: string | null;
  }[];
  profile: Record<string, string | number> | null;
  motivation: { configured: boolean; message: string };
};
type Calculation = {
  id: string;
  number: number;
  status: string;
  version: number;
  price: string | null;
  result: Result;
};
type Deal = { id: string; version: number; stage: string };

describe('Калькулятор проекта: контрольный пример, версии, этапы и права', () => {
  let t: TestApp;
  let roleId: Record<string, string>;
  beforeAll(async () => {
    t = await createTestApp();
    ({ roleId } = await calculationSetup(t));
  });
  afterAll(async () => {
    await t.close();
  });
  const team = () => [
    ...[
      'OPERATIONS_MARKETER',
      'TARGETOLOGIST',
      'VIDEOGRAPHER',
      'DESIGNER',
      'VIDEO_EDITOR',
      'SMM',
    ].map((code) => ({
      projectRoleId: roleId[code],
      quantity: 1,
      participates: true,
    })),
    // Исключённая роль не нужна ставка и не входит в ФОТ
    { projectRoleId: roleId.WEB_DEVELOPER, quantity: 1, participates: false },
  ];
  async function ownDeal(directionId = t.directions.QAITADAN) {
    const owner = await salesActor(t);
    const deal = await createDeal(t.prisma, {
      responsibleUserId: owner.user.id,
      directionId,
      stage: 'PROJECT_CALCULATION',
    });
    const service = await createService(t.prisma);
    return { ...owner, deal, services: [{ serviceId: service.id }] };
  }

  it('совпадает с Excel по всем статьям; цена не меняет ФОТ; РОП не видит ставок и профиля', async () => {
    const { api, deal, services } = await ownDeal();
    const preview = (price: string) =>
      api
        .post(`/deals/${deal.id}/calculations/preview`, {
          price,
          services,
          resources: team(),
        })
        .expect(200);
    const result = dataOf<Result>(await preview('1800000'));
    expect(result.complete).toBe(true);
    expect(result.totals).toEqual({
      price: '1800000.00',
      fotTotal: '802500.00',
      taxAmount: '54000.00',
      marginBeforeAdmin: '943500.00',
      adminShare: '618750.00',
      costTotal: '1475250.00',
      margin: '324750.00',
      marginPct: '18.04',
      breakEvenPrice: '1281437.13',
      formulaVersion: 'excel-v1',
    });
    expect(
      result.lines.every((l) => l.lineTotal === null && l.salary === null),
    ).toBe(true);
    expect(result.profile).toBeNull();
    expect(result.motivation).toEqual({
      configured: false,
      message: 'Условия мотивации не настроены',
    });
    const cheap = dataOf<Result>(await preview('900000'));
    expect(cheap.totals?.fotTotal).toBe('802500.00');
    expect(cheap.negativeMargin).toBe(true);
  });

  it('неполный расчёт сохраняется черновиком, но не фиксируется; фиксация не дублируется', async () => {
    const { api, deal, services } = await ownDeal(t.directions.ADWAVE);
    let draft = dataOf<Calculation>(
      await api
        .post(`/deals/${deal.id}/calculations`, { services, resources: team() })
        .expect(201),
    );
    expect(draft).toMatchObject({ number: 1, status: 'DRAFT', price: null });
    expect(draft.result.problems.map((p) => p.code)).toEqual([
      'PRICE_REQUIRED',
    ]);
    expect(
      errorOf(
        await api
          .post(`/calculations/${draft.id}/fix`, { version: draft.version })
          .expect(422),
      ).code,
    ).toBe('CALCULATION_INCOMPLETE');
    draft = dataOf<Calculation>(
      await api
        .put(`/calculations/${draft.id}`, {
          version: draft.version,
          price: '1800000',
          services,
          resources: team(),
        })
        .expect(200),
    );
    const fixed = dataOf<Calculation>(
      await api
        .post(`/calculations/${draft.id}/fix`, { version: draft.version })
        .expect(200),
    );
    expect(fixed.status).toBe('FIXED');
    expect(fixed.result.totals?.margin).toBe('324750.00');
    // Повтор того же запроса не создаёт второй снимок
    await api
      .post(`/calculations/${draft.id}/fix`, { version: draft.version })
      .expect(409);
    expect(
      await t.prisma.economicsCalculation.count({
        where: { proposalId: draft.id },
      }),
    ).toBe(1);

    // Новая ставка направления меняет черновики, но не зафиксированную версию
    await t.prisma.roleRateCard.create({
      data: {
        projectRoleId: roleId.OPERATIONS_MARKETER,
        directionId: t.directions.ADWAVE,
        scheme: 'PER_PROJECT',
        ratePerProject: '500000',
        validFrom: new Date('2026-01-01T00:00:00Z'),
        reason: 'Новая ставка направления',
      },
    });
    const again = dataOf<Calculation>(
      await api.get(`/calculations/${draft.id}`).expect(200),
    );
    expect(again.result.totals?.fotTotal).toBe('802500.00');
    const repriced = dataOf<Result>(
      await api
        .post(`/deals/${deal.id}/calculations/preview`, {
          price: '1800000',
          services,
          resources: team(),
        })
        .expect(200),
    );
    expect(repriced.totals?.fotTotal).toBe('902500.00');
    // Версии расчёта не попадают в список КП
    const proposals = dataOf<{ items: unknown[] }>(
      await api.get(`/deals/${deal.id}/proposals`).expect(200),
    );
    expect(proposals.items).toHaveLength(0);
  });

  it('1.5 только после фиксации; на 1.6 новая версия заменяет прежнюю; на 1.7 расчёт закрыт', async () => {
    const { api, deal } = await ownDeal();
    const move = async (current: Deal, stage: string, status = 200) =>
      api
        .post(`/deals/${current.id}/stage`, { version: current.version, stage })
        .expect(status);
    expect(
      errorOf(
        await move({ ...deal, stage: deal.stage }, 'INDIVIDUAL_PROPOSAL', 422),
      ).code,
    ).toBe('CALCULATION_REQUIRED');
    // Расчёт, как и КП, блокирует сделку и меняет её версию
    const reload = async () =>
      dataOf<Deal>(await api.get(`/deals/${deal.id}`).expect(200));
    const first = await fixedCalculation(t, api, deal.id);
    let current = dataOf<Deal>(
      await move(await reload(), 'INDIVIDUAL_PROPOSAL'),
    );
    // Черновик КП клиент не видел: на 1.6 — только после отправки
    expect(errorOf(await move(current, 'SECOND_CALL', 422)).code).toBe(
      'SENT_PROPOSAL_REQUIRED',
    );
    await sentIndividual(api, deal.id, first.id);
    current = dataOf<Deal>(await move(await reload(), 'SECOND_CALL'));
    const second = await fixedCalculation(t, api, deal.id);
    current = await reload();
    const history = dataOf<Calculation[]>(
      await api.get(`/deals/${deal.id}/calculations`).expect(200),
    );
    expect(history.map((c) => [c.id, c.number, c.status])).toEqual([
      [second.id, 2, 'FIXED'],
      [first.id, 1, 'SUPERSEDED'],
    ]);
    await move(current, 'FINAL_PROPOSAL');
    expect(
      errorOf(
        await api
          .post(`/deals/${deal.id}/calculations`, {
            services: [],
            resources: [],
          })
          .expect(422),
      ).code,
    ).toBe('CALCULATION_STAGE_INVALID');
  });

  it('права: руководство видит детали, но не меняет; чужой РОП и финансист расчёт не видят', async () => {
    const { api, deal, services } = await ownDeal();
    const draft = dataOf<Calculation>(
      await api
        .post(`/deals/${deal.id}/calculations`, {
          price: '1800000',
          services,
          resources: team(),
        })
        .expect(201),
    );
    const ceo = await salesActor(t, [Role.CEO]);
    const seen = dataOf<Calculation>(
      await ceo.api.get(`/calculations/${draft.id}`).expect(200),
    );
    expect(
      seen.result.lines.find((l) => l.roleName.length > 0)?.lineTotal,
    ).not.toBeNull();
    expect(seen.result.profile).toMatchObject({
      plannedProjectsCount: 5,
      plannedRevenue: '12800000.00',
      adminExpensesTotal: '4400000.00',
    });
    await ceo.api
      .post(`/deals/${deal.id}/calculations`, { services, resources: team() })
      .expect(403);
    const stranger = await salesActor(t);
    await stranger.api.get(`/calculations/${draft.id}`).expect(404);
    await stranger.api
      .put(`/calculations/${draft.id}`, {
        version: draft.version,
        price: '1',
        services,
        resources: team(),
      })
      .expect(404);
    const financier = await salesActor(t, [Role.FINANCIER]);
    await financier.api.get(`/deals/${deal.id}/calculations`).expect(403);
    const context = dataOf<{
      editable: boolean;
      roles: { name: string; rateStatus: string }[];
    }>(await api.get(`/deals/${deal.id}/calculation-context`).expect(200));
    expect(context.editable).toBe(true);
    expect(JSON.stringify(context)).not.toContain('400000');
    // В журнале аудита нет ставок и окладов
    const audit = await t.prisma.auditLog.findMany({
      where: { entityType: 'Calculation', entityId: draft.id },
      select: { changes: true },
    });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain('250000');
  });
});
