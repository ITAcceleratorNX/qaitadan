import { Prisma, PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import {
  createSnapshotProject,
  createDeal,
  createEmployee,
  createPaymentTerm,
} from '../support/factories';
import { toApiError } from '../../src/platform/errors/to-api-error';
describe('Проекты: ограничения БД и сохранность истории', () => {
  let database: TestDatabase;
  let db: PrismaClient;
  beforeAll(async () => {
    database = await createTestDatabase();
    db = new PrismaClient({ datasourceUrl: database.url });
  });
  afterAll(async () => {
    await db.$disconnect();
    await database.drop();
  });
  const fixture = () => createSnapshotProject(db);
  it('закрепляет проект за направлением и договором исходной сделки', async () => {
    const { project } = await fixture();
    const deal = await createDeal(db, {
      directionId: project.directionId,
      clientId: project.clientId,
    });
    const foreign = await db.direction.findUniqueOrThrow({
      where: { code: 'ADWAVE' },
    });
    await expect(
      db.project.create({
        data: {
          name: 'Чужое направление',
          dealId: deal.id,
          clientId: deal.clientId,
          directionId: foreign.id,
        },
      }),
    ).rejects.toThrow('fk_projects_deal_direction');
    await expect(
      db.project.create({
        data: {
          name: 'Чужой договор',
          dealId: deal.id,
          clientId: deal.clientId,
          directionId: project.directionId,
          contractId: project.contractId,
        },
      }),
    ).rejects.toThrow('fk_projects_contract_deal');
    await expect(
      db.project.create({
        data: {
          name: 'Дубликат',
          dealId: project.dealId,
          clientId: project.clientId,
          directionId: project.directionId,
        },
      }),
    ).rejects.toThrow();
    await expect(
      db.project.update({
        where: { id: project.id },
        data: { dealId: deal.id },
      }),
    ).rejects.toThrow('Project origin is immutable');
  });
  it('период, позиция, версия договора и распределение относятся к одному проекту/сделке', async () => {
    const a = await fixture();
    const b = await fixture();
    const bp = await db.projectPeriod.findFirstOrThrow({
      where: { projectId: b.project.id },
    });
    await expect(
      db.projectPeriod.create({
        data: {
          projectId: a.project.id,
          dealId: a.project.dealId,
          seqNo: 2,
          startsOn: new Date('2027-01-01'),
          endsOn: new Date('2027-01-31'),
          prolongationDueOn: new Date('2027-01-26'),
          contractVersionId: bp.contractVersionId,
        },
      }),
    ).rejects.toThrow('fk_periods_contract_version_deal');
    const item = await db.projectScopeItem.findFirstOrThrow({
      where: { projectId: a.project.id },
    });
    await expect(
      db.projectScopeItem.update({
        where: { id: item.id },
        data: { projectPeriodId: bp.id },
      }),
    ).rejects.toThrow('fk_scope_items_period_project');
    const foreignAssignment = await db.projectAssignment.findFirstOrThrow({
      where: { projectId: b.project.id },
    });
    await expect(
      db.projectScopeItemAssignment.create({
        data: {
          scopeItemId: item.id,
          assignmentId: foreignAssignment.id,
          projectId: a.project.id,
        },
      }),
    ).rejects.toThrow('fk_scope_assignments_assignment_project');
    const foreignItem = await db.contractItem.findFirstOrThrow({
      where: { contractVersionId: bp.contractVersionId ?? '' },
    });
    await expect(
      db.projectScopeItem.update({
        where: { id: item.id },
        data: { contractItemId: foreignItem.id },
      }),
    ).rejects.toThrow('fk_scope_items_contract_item');
  });
  it.each<Prisma.ProjectPeriodUncheckedUpdateInput>([
    { endsOn: new Date('2026-11-30') },
    { prolongationDueOn: new Date('2026-12-31') },
    { seqNo: 0 },
    { prolongationResult: 'NOT_EXTENDED' },
    { prolongationResult: 'EXTENDED' },
  ])('не допускает противоречивый период: %j', async (data) => {
    const { project } = await fixture();
    const period = await db.projectPeriod.findFirstOrThrow({
      where: { projectId: project.id },
    });
    await expect(
      db.projectPeriod.update({ where: { id: period.id }, data }),
    ).rejects.toThrow();
  });
  it('пересекающиеся периоды одной карточки отклоняются, даты границ включительны', async () => {
    const { project } = await fixture();
    const before = await db.projectPeriod.findFirstOrThrow({
      where: { projectId: project.id },
    });
    const data = {
      projectId: project.id,
      dealId: project.dealId,
      seqNo: 2,
      startsOn: new Date('2026-12-31'),
      endsOn: new Date('2027-01-31'),
      prolongationDueOn: new Date('2027-01-26'),
    };
    const error = await db.projectPeriod
      .create({ data })
      .catch((e: unknown) => e);
    expect(toApiError(error).code).toBe('PROJECT_PERIOD_OVERLAP');
    await db.projectPeriod.create({
      data: {
        ...data,
        startsOn: new Date('2027-01-01'),
        previousPeriodId: before.id,
      },
    });
    await expect(
      db.projectPeriod.update({
        where: { id: before.id },
        data: { previousPeriodId: before.id },
      }),
    ).rejects.toThrow();
  });
  it.each<Prisma.ProjectAssignmentUncheckedUpdateInput>([
    { stage: 'PRELIMINARY' },
    { projectId: null },
    { validTo: new Date('2026-11-30') },
    { endReason: 'REMOVED' },
  ])('проверяет контекст и срок назначения: %j', async (data) => {
    const { project } = await fixture();
    const assignment = await db.projectAssignment.findFirstOrThrow({
      where: { projectId: project.id },
    });
    await expect(
      db.projectAssignment.update({ where: { id: assignment.id }, data }),
    ).rejects.toThrow();
  });
  it('отрезки условий: следуют за ставкой назначения, прошлые не переписываются', async () => {
    const { project, paymentTerm } = await createSnapshotProject(db);
    const assignment = await db.projectAssignment.findFirstOrThrow({
      where: { projectId: project.id },
    });
    const { employeeId } = assignment;
    const next = await createPaymentTerm(db, employeeId, {
      scheme: 'PER_PROJECT',
      fixedAmount: null,
      perProjectAmount: '80000.00',
    });
    const pin = (paymentTermId: string | null) =>
      db.projectAssignment.update({
        where: { id: assignment.id },
        data: { paymentTermId },
      });
    const add = (day: Date, paymentTermId: string | null) =>
      db.projectAssignmentTerm.create({
        data: {
          assignmentId: assignment.id,
          employeeId,
          paymentTermId,
          validFrom: day,
        },
      });
    const saved = async () =>
      (
        await db.projectAssignmentTerm.findMany({
          where: { assignmentId: assignment.id },
          orderBy: { validFrom: 'asc' },
        })
      ).map((row) => [row.validFrom, row.paymentTermId]);
    const start = assignment.validFrom;
    const change = new Date('2026-12-16');

    // Прежний образ приложения меняет только ставку назначения
    await pin(paymentTerm.id);
    expect(await saved()).toEqual([[start, paymentTerm.id]]);
    await pin(null);
    expect(await saved()).toEqual([[start, null]]);
    await pin(paymentTerm.id);

    await add(change, next.id);
    await pin(next.id);
    expect(await saved()).toEqual([
      [start, paymentTerm.id],
      [change, next.id],
    ]);
    for (const day of ['2026-11-30', '2026-12-10', '2026-12-16'])
      await expect(add(new Date(day), next.id)).rejects.toThrow();
    await expect(
      db.projectAssignmentTerm.updateMany({
        where: { assignmentId: assignment.id, validFrom: start },
        data: { paymentTermId: next.id },
      }),
    ).rejects.toThrow('trg_assignment_terms_order');
    const stranger = await createEmployee(db);
    const foreign = await createPaymentTerm(db, stranger.id);
    await expect(add(new Date('2026-12-20'), foreign.id)).rejects.toThrow();
  });
  it('назначения не пересекаются; после закрытия в тот же день создаётся новое, история защищена', async () => {
    const { project } = await fixture();
    const old = await db.projectAssignment.findFirstOrThrow({
      where: { projectId: project.id },
    });
    const data = {
      projectId: project.id,
      employeeId: old.employeeId,
      projectRoleId: old.projectRoleId,
      stage: 'CONFIRMED' as const,
      validFrom: new Date('2026-12-02'),
    };
    await expect(db.projectAssignment.create({ data })).rejects.toThrow(
      'ex_assignments_no_overlap',
    );
    await db.projectAssignment.update({
      where: { id: old.id },
      data: { validTo: new Date('2026-12-02'), endReason: 'REMOVED' },
    });
    await db.projectAssignment.create({ data });
    await expect(
      db.projectAssignment.update({
        where: { id: old.id },
        data: { validTo: new Date('2026-12-03') },
      }),
    ).rejects.toThrow('Assignment history is immutable');
    await expect(
      db.projectAssignment.delete({ where: { id: old.id } }),
    ).rejects.toThrow('Assignment history is immutable');
  });
  it('составной FK и триггер не допускают конвертацию из чужого предподбора', async () => {
    const a = await fixture();
    const b = await fixture();
    const role = await db.projectRole.findUniqueOrThrow({
      where: { code: 'SMM' },
    });
    const employee = await createEmployee(db);
    const source = await db.projectAssignment.create({
      data: {
        dealId: a.project.dealId,
        stage: 'PRELIMINARY',
        employeeId: employee.id,
        projectRoleId: role.id,
        validFrom: new Date('2026-12-01'),
      },
    });
    await expect(
      db.projectAssignment.create({
        data: {
          projectId: b.project.id,
          stage: 'CONFIRMED',
          employeeId: employee.id,
          projectRoleId: role.id,
          validFrom: new Date('2026-12-02'),
          sourceAssignmentId: source.id,
        },
      }),
    ).rejects.toThrow('Conversion is in another deal');
  });
  it('удаление проекта не стирает объёмы, назначения и отчётность каскадом', async () => {
    const { project } = await fixture();
    await expect(
      db.project.delete({ where: { id: project.id } }),
    ).rejects.toThrow();
    expect(
      await db.projectScopeItem.count({ where: { projectId: project.id } }),
    ).toBe(2);
    expect(
      await db.projectAssignment.count({ where: { projectId: project.id } }),
    ).toBe(1);
  });
});
