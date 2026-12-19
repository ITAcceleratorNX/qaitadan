import { Role } from '../support/roles';
import { FixedClock } from '../../src/platform/time/clock';
import { type TestApp, createTestApp } from '../support/app';
import { type ApiClient, dataOf, errorOf } from '../support/http';
import { salesActor } from '../support/sales';
import { createService } from '../support/factories';
import {
  type AssignmentView,
  type ProjectView,
  holdProlongationCall,
  projectActor,
  signedProject,
} from '../support/projects';

/**
 * ТЗ 2.1 AdWave: шаблоны, условия сотрудника, привязка ставки, доли и передача.
 * Сценарии приёмки 01–13 сравнивают сохранённые параметры и связи, без сумм к выплате.
 */
type Actor = Awaited<ReturnType<typeof projectActor>>;
interface Value {
  code: string;
  state: string;
  amount: string | null;
  percent: string | null;
  serviceId?: string | null;
  overridden?: boolean;
}
interface Scheme {
  id: string;
  version: number;
  components: Value[];
  tiers: { lower: number; upper: number | null; percent: string | null }[];
}
interface Term {
  id: string;
  grade: string | null;
  validFrom: string;
  validTo: string | null;
  schemeId: string | null;
  newerSchemeId: string | null;
  values: Value[];
}
interface Rate {
  assignmentId: string;
  periodId: string;
  periodStartsOn: string;
  status: string;
  reason: string | null;
  source: string | null;
  employeeGrade: string | null;
  rateGrade: string | null;
  employeeTermId: string | null;
  originAssignmentId: string | null;
  missing: string[];
  fixedAt: string | null;
}
interface Assignment extends AssignmentView {
  sharePercent: string;
  transferSourceId: string | null;
}

const QUALITY = [
  { lower: 0, upper: 6, percent: '0' },
  { lower: 7, upper: 9, percent: '50' },
  { lower: 10, upper: 12, percent: '70' },
  { lower: 13, upper: 15, percent: '100' },
];
const SALARY = [
  { lower: 1, upper: 7, amount: '250000' },
  { lower: 8, upper: 10, amount: '330000' },
  { lower: 11, upper: 15, amount: '430000' },
  { lower: 16, upper: null, amount: '500000' },
];

describe('AdWave 2.1: условия оплаты, привязка ставки и передача проекта', () => {
  let t: TestApp;
  let ceo: ApiClient;
  let ops: ApiClient;
  let accountant: ApiClient;
  let tiktok: string;

  const set = (
    code: string,
    value: string,
    unit: 'amount' | 'percent' = 'amount',
  ) => ({
    code,
    state: 'SET',
    [unit]: value,
    ...(code === 'TIKTOK' ? { serviceId: tiktok } : {}),
  });
  const targetComponents = (fixed: string, quality: string) => [
    set('FIXED', fixed),
    set('TIKTOK', '5000'),
    set('RENEWAL', '18000'),
    // Клиент ушёл не по нашей вине: половина пролонгации и бонуса за качество
    set('RENEWAL_LEFT', '9000'),
    set('TEMP_RENEWAL', '10000'),
    set('QUALITY_MAX', quality),
    set('QUALITY_LEFT', String(Number(quality) / 2)),
    set('THIRD_PERIOD', '10000'),
    set('KPI_PERCENT', '5', 'percent'),
  ];
  async function publish(body: Record<string, unknown>) {
    const draft = dataOf<Scheme>(
      await ceo.post('/finance/adwave-schemes', body).expect(201),
    );
    return dataOf<Scheme>(
      await ceo
        .post(`/finance/adwave-schemes/${draft.id}/publish`, {
          version: draft.version,
          reason: 'Согласовано',
        })
        .expect(200),
    );
  }
  async function adwaveProject(startsOn: string, endsOn: string) {
    const { project } = await signedProject(t, ops, accountant, {
      directionId: t.directions.ADWAVE,
    });
    await t.prisma.projectPeriod.update({
      where: { id: project.latestPeriod.id },
      data: {
        startsOn: new Date(startsOn),
        endsOn: new Date(endsOn),
        // Пролонгация решается до конца периода (ck_project_periods_valid_dates)
        prolongationDueOn: new Date(startsOn),
      },
    });
    return project;
  }
  const member = (
    grade: 'JUNIOR' | 'MIDDLE' | 'SENIOR' | null,
    code = 'TARGETOLOGIST',
  ) =>
    projectActor(t, code === 'TEAM_LEAD' ? Role.TEAM_LEAD : Role.PERFORMER, {
      directionId: t.directions.ADWAVE,
      projectRoleCode: code,
    }).then(async (actor) => {
      if (grade && actor.projectRole.specializationId)
        await t.prisma.employeeSpecialization.update({
          where: {
            employeeId_specializationId: {
              employeeId: actor.employee.id,
              specializationId: actor.projectRole.specializationId,
            },
          },
          data: { level: grade },
        });
      return actor;
    });
  async function agree(
    actor: Actor,
    grade: string | null,
    validFrom: string,
    edit: (values: Value[]) => Value[] = (v) => v,
    roleCode = 'TARGETOLOGIST',
  ) {
    const query = new URLSearchParams({ roleCode, date: validFrom });
    if (grade) query.set('grade', grade);
    const proposal = dataOf<{ scheme: Scheme | null; values: Value[] }>(
      await ops
        .get(
          `/employees/${actor.employee.id}/adwave-terms/proposal?${query.toString()}`,
        )
        .expect(200),
    );
    return dataOf<Term>(
      await ops
        .post(`/employees/${actor.employee.id}/adwave-terms`, {
          roleCode,
          grade,
          validFrom,
          schemeId: proposal.scheme?.id ?? null,
          reason: 'Согласовано с сотрудником',
          values: edit(proposal.values).map((v) => ({
            code: v.code,
            state: v.state,
            amount: v.amount,
            percent: v.percent,
            serviceId: v.serviceId ?? null,
          })),
        })
        .expect(201),
    );
  }
  async function assign(
    project: ProjectView,
    actor: Actor,
    validFrom: string,
    extra: Record<string, unknown> = {},
    status = 201,
  ) {
    const current = dataOf<ProjectView>(
      await ops.get(`/projects/${project.id}`).expect(200),
    );
    return ops
      .post(`/projects/${project.id}/assignments`, {
        version: current.version,
        employeeId: actor.employee.id,
        projectRoleId: actor.projectRole.id,
        validFrom,
        ...extra,
      })
      .expect(status);
  }
  const rates = async (assignmentId: string) =>
    dataOf<Rate[]>(
      await ops
        .get(`/project-assignments/${assignmentId}/adwave-rate`)
        .expect(200),
    );
  const check = async (assignmentId: string) =>
    dataOf<Rate[]>(
      await ops
        .post(`/project-assignments/${assignmentId}/adwave-rate/check`, {})
        .expect(200),
    );
  const version = async (id: string) =>
    (await t.prisma.projectAssignment.findUniqueOrThrow({ where: { id } }))
      .version;
  async function transfer(
    from: string,
    to: Actor,
    validFrom: string,
    sharePercent: string,
    key: string,
    status = 200,
  ) {
    return ops
      .post(`/project-assignments/${from}/transfer`, {
        version: await version(from),
        employeeId: to.employee.id,
        validFrom,
        sharePercent,
        comment: 'Перераспределение нагрузки',
        idempotencyKey: key,
      })
      .expect(status);
  }

  beforeAll(async () => {
    t = await createTestApp({
      clock: new FixedClock(new Date('2026-12-02T08:00:00Z')),
    });
    ceo = (await salesActor(t, [Role.CEO])).api;
    ops = (await salesActor(t, [Role.OPERATIONS_DIRECTOR])).api;
    accountant = (await salesActor(t, [Role.ACCOUNTANT])).api;
    tiktok = (
      await createService(t.prisma, {
        name: 'Таргет + ТикТок',
        directionId: t.directions.ADWAVE,
      })
    ).id;
    for (const [grade, fixed, quality] of [
      ['JUNIOR', '25000', '5000'],
      ['MIDDLE', '30000', '22000'],
      ['SENIOR', '35000', '30000'],
    ] as const)
      await publish({
        name: `Таргетолог ${grade}`,
        roleCode: 'TARGETOLOGIST',
        grade,
        validFrom: '2026-11-01',
        reason: 'Контрольный набор ноября',
        components: targetComponents(fixed, quality),
        tiers: QUALITY,
      });
  });
  afterAll(async () => {
    await t.close();
  });

  it('01: шаблон Middle сохраняется с единицами ₸ и %', async () => {
    const list = dataOf<{ items: (Scheme & { grade: string })[] }>(
      await ceo
        .get(
          '/finance/adwave-schemes?roleCode=TARGETOLOGIST&grade=MIDDLE&date=2026-11-15',
        )
        .expect(200),
    );
    expect(list.items).toHaveLength(1);
    const values = Object.fromEntries(
      list.items[0]?.components.map((c) => [c.code, c.amount ?? c.percent]) ??
        [],
    );
    expect(values).toMatchObject({
      FIXED: '30000.00',
      TIKTOK: '5000.00',
      RENEWAL_LEFT: '9000.00',
      QUALITY_LEFT: '11000.00',
      KPI_PERCENT: '5.0000',
    });
    expect(list.items[0]?.tiers.map((r) => r.percent)).toEqual([
      '0.0000',
      '50.0000',
      '70.0000',
      '100.0000',
    ]);
  });

  it('02: ручная правка сотрудника не перезаписывается новой версией шаблона', async () => {
    const m = await member('MIDDLE');
    const term = await agree(m, 'MIDDLE', '2026-11-01', (values) =>
      values.map((v) =>
        v.code === 'QUALITY_MAX' ? { ...v, amount: '25000' } : v,
      ),
    );
    expect(term.values.filter((v) => v.overridden).map((v) => v.code)).toEqual([
      'QUALITY_MAX',
    ]);
    const next = await publish({
      name: 'Таргетолог Middle, декабрь',
      roleCode: 'TARGETOLOGIST',
      grade: 'MIDDLE',
      validFrom: '2026-12-01',
      reason: 'Новая версия',
      components: targetComponents('32000', '22000'),
      tiers: QUALITY,
    });
    const [after] = dataOf<Term[]>(
      await ops.get(`/employees/${m.employee.id}/adwave-terms`).expect(200),
    );
    expect(after).toMatchObject({ id: term.id, newerSchemeId: next.id });
    expect(after?.values.find((v) => v.code === 'QUALITY_MAX')?.amount).toBe(
      '25000.00',
    );
    expect(after?.values.find((v) => v.code === 'FIXED')?.amount).toBe(
      '30000.00',
    );
  });

  it('03: назначение без условий остаётся без ставки, после согласования — ровно одна привязка', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const s = await member('SENIOR');
    const a = dataOf<Assignment>(await assign(project, s, '2026-11-10'));
    const [pending] = await rates(a.id);
    expect(pending).toMatchObject({
      status: 'NEEDS_CLARIFICATION',
      reason: 'NO_EMPLOYEE_TERMS',
      fixedAt: null,
    });
    await agree(s, 'SENIOR', '2026-11-01');
    const [fixed] = await check(a.id);
    expect(fixed).toMatchObject({
      status: 'FIXED',
      source: 'EMPLOYEE_TERMS',
      rateGrade: 'SENIOR',
    });
    const [again] = await check(a.id);
    expect(again?.fixedAt).toBe(fixed?.fixedAt);
    expect(
      await t.prisma.adwaveAssignmentRate.count({
        where: { assignmentId: a.id },
      }),
    ).toBe(1);
  });

  it('04: смена грейда с 01.12 не меняет ставку назначения от 30.11', async () => {
    const g = await member('MIDDLE');
    const middle = await agree(g, 'MIDDLE', '2026-11-01');
    const senior = await agree(g, 'SENIOR', '2026-12-01');
    const november = await adwaveProject('2026-11-10', '2026-12-09');
    const old = dataOf<Assignment>(await assign(november, g, '2026-11-30'));
    const december = await adwaveProject('2026-12-01', '2026-12-31');
    const fresh = dataOf<Assignment>(await assign(december, g, '2026-12-01'));
    expect((await check(old.id))[0]).toMatchObject({
      employeeTermId: middle.id,
      rateGrade: 'MIDDLE',
    });
    expect((await rates(fresh.id))[0]).toMatchObject({
      employeeTermId: senior.id,
      rateGrade: 'SENIOR',
    });
    const terms = dataOf<Term[]>(
      await ops.get(`/employees/${g.employee.id}/adwave-terms`).expect(200),
    );
    expect(terms.find((x) => x.id === middle.id)?.validTo).toBe('2026-12-01');
  });

  it('05, 11: передача от Senior к Middle с 19.11 сохраняет ставку Senior; повтор без дублей', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const s = await member('SENIOR');
    const m = await member('MIDDLE');
    await agree(s, 'SENIOR', '2026-11-01');
    await agree(m, 'MIDDLE', '2026-11-01');
    const a = dataOf<Assignment>(await assign(project, s, '2026-11-10'));
    expect((await rates(a.id))[0]?.status).toBe('FIXED');
    const termsBefore = await t.prisma.adwaveEmployeeTerm.count({
      where: { employeeId: m.employee.id },
    });
    const result = dataOf<{
      assignments: Assignment[];
      rateOriginAssignmentId: string;
    }>(await transfer(a.id, m, '2026-11-19', '100', 'transfer-05'));
    const [closed, created] = result.assignments;
    expect(closed).toMatchObject({
      id: a.id,
      validTo: '2026-11-19',
      endReason: 'REPLACED',
    });
    expect(created).toMatchObject({
      employeeId: m.employee.id,
      validFrom: '2026-11-19',
      sharePercent: '100.0000',
      transferSourceId: a.id,
    });
    expect(result.rateOriginAssignmentId).toBe(a.id);
    expect((await rates(created?.id ?? ''))[0]).toMatchObject({
      status: 'FIXED',
      source: 'TRANSFER',
      rateGrade: 'SENIOR',
      employeeGrade: 'MIDDLE',
      originAssignmentId: a.id,
    });
    expect(
      await t.prisma.adwaveEmployeeTerm.count({
        where: { employeeId: m.employee.id },
      }),
    ).toBe(termsBefore);
    // 11: тот же ключ — прежний результат, без новых записей
    const count = await t.prisma.projectAssignment.count({
      where: { projectId: project.id },
    });
    const repeated = dataOf<{ assignments: Assignment[] }>(
      await ops
        .post(`/project-assignments/${a.id}/transfer`, {
          version: 1,
          employeeId: m.employee.id,
          validFrom: '2026-11-19',
          sharePercent: '100',
          comment: 'Перераспределение нагрузки',
          idempotencyKey: 'transfer-05',
        })
        .expect(200),
    );
    expect(repeated.assignments.map((r) => r.id)).toEqual(
      result.assignments.map((r) => r.id),
    );
    expect(
      await t.prisma.projectAssignment.count({
        where: { projectId: project.id },
      }),
    ).toBe(count);
    expect(
      errorOf(
        await ops
          .post(`/project-assignments/${a.id}/transfer`, {
            version: 1,
            employeeId: m.employee.id,
            validFrom: '2026-11-20',
            sharePercent: '100',
            comment: 'Другая передача',
            idempotencyKey: 'transfer-05',
          })
          .expect(409),
      ).code,
    ).toBe('TRANSFER_KEY_REUSED');
    // Конкурирующее изменение с устаревшей версией отклоняется, прежнее не закрывается частично
    const other = await member('MIDDLE');
    const stale = await version(created?.id ?? '');
    await transfer(
      created?.id ?? '',
      other,
      '2026-11-25',
      '50',
      'transfer-11a',
    );
    expect(
      errorOf(
        await ops
          .post(`/project-assignments/${created?.id ?? ''}/transfer`, {
            version: stale,
            employeeId: other.employee.id,
            validFrom: '2026-11-26',
            sharePercent: '50',
            comment: 'Параллельно',
            idempotencyKey: 'transfer-11b',
          })
          .expect(409),
      ).code,
    ).toBe('CONCURRENT_MODIFICATION');
  });

  it('06: передача 50 % с 25.11, затем остатка с 02.12', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const first = await member('SENIOR');
    const second = await member('MIDDLE');
    await agree(first, 'SENIOR', '2026-11-01');
    const a = dataOf<Assignment>(await assign(project, first, '2026-11-10'));
    const half = dataOf<{ assignments: Assignment[] }>(
      await transfer(a.id, second, '2026-11-25', '50', 'transfer-06a'),
    );
    const rest = half.assignments.find(
      (r) => r.employeeId === first.employee.id && r.id !== a.id,
    );
    expect(rest).toMatchObject({
      validFrom: '2026-11-25',
      sharePercent: '50.0000',
    });
    await transfer(rest?.id ?? '', second, '2026-12-02', '50', 'transfer-06b');
    const rows = await t.prisma.projectAssignment.findMany({
      where: { projectId: project.id, projectRoleId: first.projectRole.id },
      orderBy: [{ validFrom: 'asc' }, { employeeId: 'asc' }],
    });
    const view = rows.map((r) => [
      r.employeeId === first.employee.id ? 'first' : 'second',
      r.validFrom.toISOString().slice(0, 10),
      r.validTo?.toISOString().slice(0, 10) ?? null,
      r.sharePercent.toFixed(),
    ]);
    expect(view).toEqual(
      expect.arrayContaining([
        ['first', '2026-11-10', '2026-11-25', '100'],
        ['first', '2026-11-25', '2026-12-02', '50'],
        ['second', '2026-11-25', '2026-12-02', '50'],
        ['second', '2026-12-02', null, '100'],
      ]),
    );
    expect(view).toHaveLength(4);
    // У каждой части исходная ставка первого исполнителя
    for (const row of rows.filter((r) => r.employeeId === second.employee.id))
      expect((await rates(row.id))[0]).toMatchObject({
        source: 'TRANSFER',
        originAssignmentId: a.id,
        rateGrade: 'SENIOR',
      });
  });

  it('07: 60 % + 50 % на одну роль отклоняются с датой, разные роли — раздельно', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const x = await member('MIDDLE');
    const y = await member('MIDDLE');
    await assign(project, x, '2026-11-10', { sharePercent: '60' });
    const error = errorOf(
      await assign(project, y, '2026-11-25', { sharePercent: '50' }, 409),
    );
    expect(error).toMatchObject({
      code: 'ASSIGNMENT_SHARE_EXCEEDED',
      details: { from: '2026-11-25', to: null, available: '40' },
    });
    const lead = await member(null, 'TEAM_LEAD');
    await assign(project, lead, '2026-11-25', { sharePercent: '50' });
    // 10: доля 0 и дата вне периода отклоняются, записи не меняются
    expect(
      errorOf(
        await assign(project, y, '2026-11-25', { sharePercent: '0' }, 422),
      ).code,
    ).toBe('ASSIGNMENT_SHARE_INVALID');
    expect(errorOf(await assign(project, y, '2026-12-20', {}, 422)).code).toBe(
      'ASSIGNMENT_OUTSIDE_PERIOD',
    );
  });

  it('08: короткий период на границе месяцев и расторжение не меняют исходный срок', async () => {
    const project = await adwaveProject('2026-11-25', '2026-12-08');
    const period = project.latestPeriod.id;
    // Данные периода ведёт ответственный тимлид проекта (project.period.write, RESPONSIBLE)
    const lead = await member(null, 'TEAM_LEAD');
    await assign(project, lead, '2026-11-25');
    await t.prisma.project.update({
      where: { id: project.id },
      data: { responsibleUserId: lead.user.id },
    });
    const projects = await t.prisma.project.count();
    expect(
      errorOf(
        await lead.api
          .put(`/project-periods/${period}/adwave-facts`, {
            terminatedOn: '2026-12-20',
            churnReason: 'NOT_OUR_FAULT',
            reason: 'Расторжение',
          })
          .expect(422),
      ).code,
    ).toBe('PERIOD_TERMINATION_OUTSIDE');
    const facts = dataOf<{ version: number; terminatedOn: string }>(
      await lead.api
        .put(`/project-periods/${period}/adwave-facts`, {
          serviceId: tiktok,
          projectAmount: '300000',
          contractFixedAmount: '200000',
          kpiAmount: '100000',
          terminatedOn: '2026-12-03',
          churnReason: 'NOT_OUR_FAULT',
          reason: 'Расторжение',
        })
        .expect(200),
    );
    expect(facts).toMatchObject({ version: 1, terminatedOn: '2026-12-03' });
    // Опер. директор ведёт данные периода во всех проектах, даже вне команды
    expect(
      dataOf<{ editable: boolean }>(
        await ops.get(`/project-periods/${period}/adwave-facts`).expect(200),
      ).editable,
    ).toBe(true);
    await ops
      .put(`/project-periods/${period}/adwave-facts`, {
        version: facts.version,
        serviceId: tiktok,
        projectAmount: '300000',
        contractFixedAmount: '200000',
        kpiAmount: '100000',
        terminatedOn: '2026-12-04',
        churnReason: 'OUR_FAULT',
        reason: 'Уточнение даты',
      })
      .expect(200);
    // CEO данные видит, но права менять периоды у него нет: форма только для чтения
    expect(
      dataOf<{ editable: boolean }>(
        await ceo.get(`/project-periods/${period}/adwave-facts`).expect(200),
      ).editable,
    ).toBe(false);
    const stored = await t.prisma.projectPeriod.findUniqueOrThrow({
      where: { id: period },
    });
    expect(stored.startsOn.toISOString().slice(0, 10)).toBe('2026-11-25');
    expect(stored.endsOn.toISOString().slice(0, 10)).toBe('2026-12-08');
    expect(await t.prisma.project.count()).toBe(projects);
    const input = dataOf<{ facts: { kpiAmount: string }; gaps: unknown[] }>(
      await ops
        .get(`/project-periods/${period}/adwave-calculation-input`)
        .expect(200),
    );
    expect(input.facts.kpiAmount).toBe('100000.00');
    expect(JSON.stringify(input)).not.toMatch(/salary|payout/i);
  });

  it('09: явный ноль тимлида, пропуск Junior и процент копирайтера', async () => {
    const lead = await member(null, 'TEAM_LEAD');
    const leadScheme = await publish({
      name: 'Тимлид',
      roleCode: 'TEAM_LEAD',
      validFrom: '2026-11-01',
      reason: 'Контрольный набор',
      components: [
        set('FIXED', '0'),
        set('TIKTOK', '8000'),
        set('RENEWAL', '15000'),
        set('RENEWAL_LEFT', '7500'),
        set('TEMP_RENEWAL', '10000'),
        set('QUALITY_MAX', '20000'),
        set('QUALITY_LEFT', '10000'),
        set('THIRD_PERIOD', '20000'),
        set('KPI_PERCENT', '10', 'percent'),
      ],
      tiers: SALARY,
    });
    const leadTerm = await agree(
      lead,
      null,
      '2026-11-01',
      (v) => v,
      'TEAM_LEAD',
    );
    expect(leadTerm.schemeId).toBe(leadScheme.id);
    expect(leadTerm.values.find((v) => v.code === 'FIXED')).toMatchObject({
      state: 'SET',
      amount: '0.00',
    });
    const junior = await member('JUNIOR');
    const juniorTerm = await agree(junior, 'JUNIOR', '2026-11-01', (values) =>
      values.map((v) =>
        v.code === 'TIKTOK'
          ? {
              ...v,
              state: 'NEEDS_CLARIFICATION',
              amount: null,
              serviceId: null,
            }
          : v,
      ),
    );
    expect(juniorTerm.values.find((v) => v.code === 'TIKTOK')).toMatchObject({
      state: 'NEEDS_CLARIFICATION',
      amount: null,
    });
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const a = dataOf<Assignment>(await assign(project, junior, '2026-11-10'));
    expect((await rates(a.id))[0]).toMatchObject({
      status: 'FIXED',
      missing: ['TIKTOK'],
    });
    const copywriter = await member(null, 'COPYWRITER');
    await t.prisma.employeeDirection.upsert({
      where: {
        employeeId_directionId: {
          employeeId: copywriter.employee.id,
          directionId: t.directions.ADWAVE,
        },
      },
      create: {
        employeeId: copywriter.employee.id,
        directionId: t.directions.ADWAVE,
      },
      update: {},
    });
    const proposal = dataOf<{ values: Value[] }>(
      await ops
        .get(
          `/employees/${copywriter.employee.id}/adwave-terms/proposal?roleCode=COPYWRITER&date=2026-11-01`,
        )
        .expect(200),
    );
    // Процент не подставляется шаблоном
    expect(proposal.values).toEqual([
      expect.objectContaining({
        code: 'PROJECT_PERCENT',
        state: 'NEEDS_CLARIFICATION',
        percent: null,
      }),
    ]);
    const body = {
      roleCode: 'COPYWRITER',
      validFrom: '2026-11-01',
      reason: 'Индивидуальный процент',
      values: [{ code: 'PROJECT_PERCENT', state: 'SET', percent: '4' }],
    };
    const copy = dataOf<Term>(
      await ops
        .post(`/employees/${copywriter.employee.id}/adwave-terms`, body)
        .expect(201),
    );
    expect(copy.values).toEqual([
      expect.objectContaining({ code: 'PROJECT_PERCENT', percent: '4.0000' }),
    ]);
    await ops
      .post(`/employees/${copywriter.employee.id}/adwave-terms`, {
        ...body,
        validFrom: '2026-11-02',
        values: [...body.values, set('QUALITY_MAX', '1000')],
      })
      .expect(422);
  });

  it('10: ошибочная версия не публикуется, старые записи не меняются', async () => {
    await ceo
      .post('/finance/adwave-schemes', {
        name: 'Ошибка',
        roleCode: 'TARGETOLOGIST',
        grade: 'SENIOR',
        validFrom: '2027-01-01',
        reason: 'Проверка',
        components: [set('KPI_PERCENT', '101', 'percent')],
        tiers: [],
      })
      .expect(422);
    const clash = dataOf<Scheme>(
      await ceo
        .post('/finance/adwave-schemes', {
          name: 'Пересечение шкалы',
          roleCode: 'TARGETOLOGIST',
          grade: 'SENIOR',
          validFrom: '2027-01-01',
          reason: 'Проверка',
          components: targetComponents('35000', '30000'),
          tiers: [
            { lower: 0, upper: 7, percent: '0' },
            { lower: 7, upper: 15, percent: '100' },
          ],
        })
        .expect(201),
    );
    await ceo
      .post(`/finance/adwave-schemes/${clash.id}/publish`, {
        version: clash.version,
        reason: 'Проверка',
      })
      .expect(422);
    const published = await t.prisma.adwavePayScheme.findMany({
      where: { status: 'PUBLISHED', grade: 'SENIOR' },
    });
    expect(published.map((s) => s.validTo)).toEqual([null]);
  });

  it('12: тимлид без права на суммы не видит ставку, команду ведёт', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const s = await member('SENIOR');
    const a = dataOf<Assignment>(await assign(project, s, '2026-11-10'));
    const lead = (await salesActor(t, [Role.TEAM_LEAD], [t.directions.ADWAVE]))
      .api;
    await lead.get(`/project-assignments/${a.id}/adwave-rate`).expect(403);
    await lead.get(`/projects/${project.id}/adwave-rates`).expect(403);
    await lead
      .get(
        `/project-periods/${project.latestPeriod.id}/adwave-calculation-input`,
      )
      .expect(403);
    await lead.get(`/employees/${s.employee.id}/adwave-terms`).expect(403);
    const team = await ops
      .get(`/projects/${project.id}/assignments`)
      .expect(200);
    expect(JSON.stringify(team.body)).not.toMatch(/parameters|employeeTermId/);
  });

  it('13: Qaitadan не меняется, публикация и смена состава не создают начислений', async () => {
    const accruals = await t.prisma.accrual.count();
    const { project } = await signedProject(t, ops, accountant);
    const smm = await projectActor(t, Role.PERFORMER);
    const other = await projectActor(t, Role.PERFORMER);
    // Прежняя логика: в Qaitadan доли не ограничиваются и ставка AdWave не подбирается
    for (const actor of [smm, other]) {
      const current = dataOf<ProjectView>(
        await ops.get(`/projects/${project.id}`).expect(200),
      );
      await ops
        .post(`/projects/${project.id}/assignments`, {
          version: current.version,
          employeeId: actor.employee.id,
          projectRoleId: actor.projectRole.id,
        })
        .expect(201);
    }
    expect(
      await t.prisma.adwaveAssignmentRate.count({
        where: { projectId: project.id },
      }),
    ).toBe(0);
    await ops.get(`/projects/${project.id}/adwave-rates`).expect(404);
    expect(await t.prisma.accrual.count()).toBe(accruals);
    expect(accruals).toBe(0);
  });

  it('продление: новый период получает ставку по условиям на дату его начала', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const periodId = project.latestPeriod.id;
    const lead = await member(null, 'TEAM_LEAD');
    await assign(project, lead, '2026-11-10');
    await t.prisma.project.update({
      where: { id: project.id },
      data: { responsibleUserId: lead.user.id },
    });
    const s = await member('MIDDLE');
    const middle = await agree(s, 'MIDDLE', '2026-11-01');
    const a = dataOf<Assignment>(await assign(project, s, '2026-11-10'));
    await holdProlongationCall(lead.api, periodId);
    const period = await t.prisma.projectPeriod.findUniqueOrThrow({
      where: { id: periodId },
    });
    await lead.api
      .post(`/project-periods/${periodId}/prolongation`, {
        version: period.version,
        result: 'EXTENDED',
        startsOn: '2026-12-10',
        endsOn: '2027-01-09',
      })
      .expect(200);
    const views = await rates(a.id);
    expect(
      views.map((r) => [r.periodStartsOn, r.status, r.employeeTermId]),
    ).toEqual([
      ['2026-11-10', 'FIXED', middle.id],
      ['2026-12-10', 'FIXED', middle.id],
    ]);
  });

  it('фильтр «Требует уточнения» находит назначение без условий', async () => {
    const project = await adwaveProject('2026-11-10', '2026-12-09');
    const s = await member('SENIOR');
    const a = dataOf<Assignment>(await assign(project, s, '2026-11-10'));
    const page = dataOf<{ items: Rate[] }>(
      await ops
        .get(`/finance/adwave-rates/issues?projectId=${project.id}`)
        .expect(200),
    );
    expect(page.items.map((r) => [r.assignmentId, r.reason])).toEqual([
      [a.id, 'NO_EMPLOYEE_TERMS'],
    ]);
  });
});
