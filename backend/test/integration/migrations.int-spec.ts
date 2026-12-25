import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createEmptyDatabase } from '../support/database';
import { applyMigrations } from '../support/migrations';
import {
  createUser,
  createClient,
  createDeal,
  createProjectWithoutTerms,
  createSnapshotProject,
} from '../support/factories';

/**
 * Миграции настоящей командой `prisma migrate deploy` на пустой базе (§8 плана).
 *
 * До запуска схема собрана в одну базовую миграцию (решение №35). Следующая миграция,
 * которая меняет таблицу с рабочим экраном, добавляет сюда проверку сохранности:
 * `applyMigrations(url, { before: '<имя>' })`, записи, остальные миграции и сравнение.
 */
describe('Миграции на пустой базе (§8.3)', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await createEmptyDatabase();
    applyMigrations(database.url);
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  it('применяются полностью', async () => {
    const [{ pending }] = await prisma.$queryRaw<[{ pending: bigint }]>`
      SELECT count(*) AS pending FROM "_prisma_migrations"
      WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL`;
    expect(pending).toBe(0n);
  });

  it('создают обязательные справочные значения без демо-данных', async () => {
    const directions = await prisma.direction.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        prolongationOwnerRole: { select: { code: true } },
        complexityLevels: {
          select: { level: true },
          orderBy: { level: 'asc' },
        },
      },
    });
    expect(
      directions.map((direction) => ({
        code: direction.code,
        owner: direction.prolongationOwnerRole.code,
        levels: direction.complexityLevels.map(({ level }) => level),
      })),
    ).toEqual([
      {
        code: 'QAITADAN',
        owner: 'OPERATIONS_MARKETER',
        levels: [1, 2, 3],
      },
      { code: 'ADWAVE', owner: 'TEAM_LEAD', levels: [1, 2, 3] },
    ]);

    expect(
      await prisma.dealLossReason.count({ where: { code: 'OTHER' } }),
    ).toBe(1);
    expect(
      await prisma.prolongationRefusalReason.count({
        where: { code: 'OTHER' },
      }),
    ).toBe(1);
    expect(await prisma.workUnit.count()).toBe(11);
    expect(await prisma.user.count()).toBe(0);
    expect(await prisma.employee.count()).toBe(0);
  });

  it('роль в проекте ссылается на специализацию с тем же кодом', async () => {
    const roles = await prisma.projectRole.findMany({
      select: { code: true, specialization: { select: { code: true } } },
    });
    // 8 базовых и копирайтер AdWave (ТЗ 2.1)
    expect(roles).toHaveLength(9);
    for (const role of roles) {
      if (role.specialization) expect(role.specialization.code).toBe(role.code);
    }
    expect(
      roles.filter((role) => role.specialization).map((role) => role.code),
    ).toEqual(
      expect.arrayContaining([
        'TARGETOLOGIST',
        'SMM',
        'DESIGNER',
        'VIDEOGRAPHER',
        'VIDEO_EDITOR',
        'WEB_DEVELOPER',
      ]),
    );
  });
});

describe('Миграция единиц работ и специализаций', () => {
  it('сохраняет дробные объёмы и ссылки существующих записей', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'work_units_specializations' });
      const unit = await prisma.workUnit.findUniqueOrThrow({
        where: { code: 'REELS' },
        select: { id: true },
      });
      const smm = await prisma.specialization.findUniqueOrThrow({
        where: { code: 'SMM' },
        select: { id: true },
      });
      const service = await prisma.service.create({
        data: {
          name: 'Старая услуга',
          unitPrice: '2',
          workUnitId: unit.id,
          baseVolume: '0.125',
        },
      });
      const [employee] = await prisma.$queryRaw<{ id: string }[]>`
        WITH employee AS (
          INSERT INTO employees (id, full_name, category, updated_at)
          VALUES (gen_random_uuid(), 'Тестовый сотрудник', 'STAFF', now()) RETURNING id
        )
        INSERT INTO employee_specializations (employee_id, specialization_id)
        SELECT id, ${smm.id}::uuid FROM employee
        RETURNING employee_id AS id
      `;
      if (!employee) throw new Error('pre-migration employee was not inserted');

      applyMigrations(database.url);

      expect(
        await prisma.workUnit.findUniqueOrThrow({ where: { id: unit.id } }),
      ).toMatchObject({ code: 'REELS', quantityPrecision: 3 });
      const migratedService = await prisma.service.findUniqueOrThrow({
        where: { id: service.id },
      });
      expect(migratedService.workUnitId).toBe(unit.id);
      expect(migratedService.baseVolume?.toString()).toBe('0.125');
      expect(
        await prisma.specialization.findUniqueOrThrow({
          where: { id: smm.id },
          include: { directions: true, employees: true },
        }),
      ).toMatchObject({
        isSystem: true,
        directions: [],
        employees: [{ employeeId: employee.id }],
      });
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция версий каталожных цен', () => {
  it('переносит нулевые и дробные цены, сохраняет ручной пакет в архиве', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'catalog_prices_packages' });
      const service = await prisma.service.create({
        data: {
          name: 'До миграции',
          type: 'MONTHLY',
          billingUnit: 'месяц',
          unitPrice: '0',
        },
      });
      const pkg = await prisma.package.create({
        data: {
          name: 'Ручной до миграции',
          price: '123.45',
          items: {
            create: {
              source: 'MANUAL',
              name: 'Историческая строка',
              quantity: '1',
              unitPrice: '123.45',
              sortOrder: 0,
            },
          },
        },
      });
      applyMigrations(database.url);
      const price = await prisma.catalogPriceVersion.findFirstOrThrow({
        where: { serviceId: service.id },
      });
      expect(price.amount?.toFixed(2)).toBe('0.00');
      const packagePrice = await prisma.catalogPriceVersion.findFirstOrThrow({
        where: { packageId: pkg.id },
      });
      expect(packagePrice.amount?.toFixed(2)).toBe('123.45');
      const restored = await prisma.package.findUniqueOrThrow({
        where: { id: pkg.id },
        include: { items: true },
      });
      expect(restored).toMatchObject({
        isActive: false,
        items: [{ name: 'Историческая строка' }],
      });
      await expect(
        prisma.catalogPriceVersion.create({
          data: {
            serviceId: service.id,
            amount: '1',
            validFrom: price.validFrom,
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция контекстов нормативов', () => {
  it('сохраняет ID, суммы, периоды и ссылки прежних нормативов', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'capacity_norms_context' });
      const role = await prisma.projectRole.findUniqueOrThrow({
        where: { code: 'SMM' },
      });
      const unit = await prisma.workUnit.findUniqueOrThrow({
        where: { code: 'REELS' },
        select: { id: true },
      });
      const id = '20261208-0000-4000-8000-000000000003';
      await prisma.$executeRaw`INSERT INTO capacity_norms (id, project_role_id, metric, work_unit_id, value, valid_from, valid_to, updated_at)
        VALUES (${id}::uuid, ${role.id}::uuid, 'UNITS_PER_MONTH', ${unit.id}::uuid, 30.125, '2020-01-01', '2020-12-31', CURRENT_TIMESTAMP)`;
      applyMigrations(database.url);
      const norm = await prisma.capacityNorm.findUniqueOrThrow({
        where: { id },
      });
      expect(norm).toMatchObject({
        projectRoleId: role.id,
        specializationId: role.specializationId,
        workUnitId: unit.id,
        context: 'EMPLOYEE',
        periodCount: 1,
        periodUnit: 'MONTH',
        minValue: null,
        maxValue: null,
        isActive: true,
      });
      expect(norm.value?.toString()).toBe('30.125');
      expect(norm.validFrom.toISOString().slice(0, 10)).toBe('2020-01-01');
      expect(norm.validTo?.toISOString().slice(0, 10)).toBe('2020-12-31');
      await expect(
        prisma.capacityNorm.create({
          data: {
            specializationId: role.specializationId,
            metric: 'UNITS_PER_MONTH',
            workUnitId: unit.id,
            value: '1',
            periodCount: 1,
            periodUnit: 'MONTH',
            validFrom: new Date('2020-01-01'),
          },
        }),
      ).rejects.toThrow();
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция базовых ставок', () => {
  it('сохраняет ID, область роли, суммы и даты дореформенной записи', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'base_rate_versions' });
      const role = await prisma.projectRole.findUniqueOrThrow({
        where: { code: 'SMM' },
        select: { id: true, specializationId: true },
      });
      const before = await prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO role_rate_cards
          (id, project_role_id, base_salary, planned_projects_per_person, rate_per_project, valid_from, valid_to, updated_at)
        VALUES (gen_random_uuid(), ${role.id}::uuid, 250000, 5, 50000, DATE '2026-01-01', DATE '2026-12-31', now())
        RETURNING id
      `;
      const inserted = before[0];
      if (!inserted) throw new Error('pre-migration row was not inserted');
      applyMigrations(database.url);
      const after = await prisma.roleRateCard.findUniqueOrThrow({
        where: { id: inserted.id },
      });
      expect(after).toMatchObject({
        id: inserted.id,
        projectRoleId: role.id,
        specializationId: role.specializationId,
        plannedProjectsPerPerson: 5,
      });
      expect(after.baseSalary?.toString()).toBe('250000');
      expect(after.ratePerProject?.toString()).toBe('50000');
      expect(after.validFrom.toISOString().slice(0, 10)).toBe('2026-01-01');
      expect(after.validTo?.toISOString().slice(0, 10)).toBe('2026-12-31');
      expect(after.reason).toBe('Миграция существующей базовой ставки');
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция индивидуальной оплаты', () => {
  it('сохраняет прежние ID, суммы, единицу работы, даты и диапазоны', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'individual_payment_terms' });
      const [legacy] = await prisma.$queryRaw<
        { id: string; workUnitId: string }[]
      >`
        WITH employee AS (
          INSERT INTO employees (id, full_name, category, updated_at)
          VALUES (gen_random_uuid(), 'Тестовый исполнитель', 'STAFF', now()) RETURNING id
        )
        INSERT INTO payment_terms
          (id, employee_id, scheme, unit_rate, work_unit_id, valid_from, valid_to, updated_at)
        SELECT gen_random_uuid(), employee.id, 'PER_UNIT', 3500, work_units.id,
          DATE '2026-01-01', DATE '2026-03-31', now()
        FROM employee CROSS JOIN work_units WHERE work_units.code = 'REELS'
        RETURNING id, work_unit_id AS "workUnitId"
      `;
      if (!legacy) throw new Error('pre-migration term was not inserted');
      const [tier] = await prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO payment_term_tiers (id, payment_term_id, from_volume, to_volume, rate)
        VALUES (gen_random_uuid(), ${legacy.id}::uuid, 0, 45, 3500) RETURNING id
      `;
      applyMigrations(database.url);
      const term = await prisma.paymentTerm.findUniqueOrThrow({
        where: { id: legacy.id },
        include: { tiers: true },
      });
      expect(term).toMatchObject({
        id: legacy.id,
        workUnitId: legacy.workUnitId,
        validFrom: new Date('2026-01-01'),
        validTo: new Date('2026-03-31'),
        tiers: [{ id: tier?.id, fromInclusive: true, toInclusive: false }],
      });
      expect(term.unitRate?.toFixed(2)).toBe('3500.00');
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция основания финансового профиля', () => {
  it('переносит основание создания из журнала и не выдумывает его', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'financial_parameter_reason' });
      const [withAudit, withoutAudit] = await prisma.$queryRaw<
        { id: string }[]
      >`
        WITH author AS (
          INSERT INTO users (id, email, password_hash, full_name, updated_at)
          VALUES (gen_random_uuid(), 'finance@example.test', 'x', 'Тестовый автор', now())
          RETURNING id
        )
        INSERT INTO financial_parameter_sets
          (id, version_no, name, effective_from, planned_projects_count,
           avg_agency_check, tax_rate, created_by_id, updated_at)
        SELECT gen_random_uuid(), n, 'Профиль ' || n, DATE '2026-01-01' + n,
          5, 2560000, 0.03, author.id, now()
        FROM author CROSS JOIN generate_series(1, 2) AS n
        ORDER BY n
        RETURNING id
      `;
      if (!withAudit || !withoutAudit)
        throw new Error('pre-migration profiles were not inserted');
      // Утверждённую версию защищает триггер: перенос не должен на нём упасть
      await prisma.$executeRaw`
        UPDATE financial_parameter_sets
        SET status = 'ACTIVE', approved_by_id = created_by_id, approved_at = now()
        WHERE id = ${withAudit.id}::uuid
      `;
      await prisma.$executeRaw`
        INSERT INTO audit_log (action, entity_type, entity_id, reason, occurred_at)
        VALUES
          ('CREATE', 'FinancialParameterSet', ${withAudit.id}, 'План на год', now() - interval '1 day'),
          ('STATUS_CHANGE', 'FinancialParameterSet', ${withAudit.id}, 'Активация', now())
      `;
      applyMigrations(database.url);
      const rows = await prisma.financialParameterSet.findMany({
        select: { id: true, reason: true },
      });
      expect(rows).toEqual(
        expect.arrayContaining([
          { id: withAudit.id, reason: 'План на год' },
          { id: withoutAudit.id, reason: null },
        ]),
      );
      // После переноса основание утверждённой версии снова защищено
      await expect(
        prisma.$executeRaw`
          UPDATE financial_parameter_sets SET reason = 'Другое'
          WHERE id = ${withAudit.id}::uuid
        `,
      ).rejects.toThrow(/immutable/);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграции жизненного цикла и шкалы сложности проектов', () => {
  /** Проект до миграций ADR-27: статус «Запуск» и уровень сложности `level`. */
  async function legacyProject(prisma: PrismaClient, level: number) {
    const [row] = await prisma.$queryRaw<{ id: string }[]>`
      WITH author AS (
        INSERT INTO users (id, email, password_hash, full_name, updated_at)
        VALUES (gen_random_uuid(), 'projects@example.test', 'x', 'Автор', now())
        RETURNING id
      ), client AS (
        INSERT INTO clients (id, name, updated_at)
        VALUES (gen_random_uuid(), 'Клиент', now())
        RETURNING id
      ), direction AS (
        SELECT id FROM directions WHERE code = 'QAITADAN'
      ), deal AS (
        INSERT INTO deals (id, title, client_id, responsible_user_id, direction_id, updated_at)
        SELECT gen_random_uuid(), 'Сделка', client.id, author.id, direction.id, now()
        FROM client, author, direction
        RETURNING id, client_id, direction_id
      )
      INSERT INTO projects (id, client_id, deal_id, direction_id, complexity_level_id, name, updated_at)
      SELECT gen_random_uuid(), deal.client_id, deal.id, deal.direction_id, l.id, 'Проект', now()
      FROM deal
      JOIN project_complexity_levels l ON l.direction_id = deal.direction_id AND l.level = ${level}
      RETURNING id
    `;
    if (!row) throw new Error('legacy project was not inserted');
    return row.id;
  }

  it('сохраняет проект: «Запуск» становится «Формированием команды», уровень 2 — «Средняя»', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'project_lifecycle' });
      const id = await legacyProject(prisma, 2);
      applyMigrations(database.url);
      const project = await prisma.project.findUniqueOrThrow({
        where: { id },
        include: { complexity: true },
      });
      expect(project).toMatchObject({
        status: 'TEAM_FORMING',
        teamConfirmedAt: null,
        complexityComment: null,
        complexity: { level: 2, name: 'Средняя' },
      });
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });

  it('останавливается, если проект ссылается на удаляемый уровень 4–5', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'project_lifecycle' });
      await legacyProject(prisma, 5);
      expect(() => {
        applyMigrations(database.url);
      }).toThrow();
      expect(await prisma.projectComplexityLevel.count()).toBe(10);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция причины замены и условий оплаты назначений', () => {
  it('сохраняет назначения, прежней замене пишет явную пометку, а не причину', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, {
        before: 'assignment_reason_payment_term',
      });
      const [row] = await prisma.$queryRaw<{ old: string; next: string }[]>`
        WITH author AS (
          INSERT INTO users (id, email, password_hash, full_name, updated_at)
          VALUES (gen_random_uuid(), 'team@example.test', 'x', 'Автор', now())
          RETURNING id
        ), client AS (
          INSERT INTO clients (id, name, updated_at)
          VALUES (gen_random_uuid(), 'Клиент', now()) RETURNING id
        ), direction AS (
          SELECT id FROM directions WHERE code = 'QAITADAN'
        ), deal AS (
          INSERT INTO deals (id, title, client_id, responsible_user_id, direction_id, updated_at)
          SELECT gen_random_uuid(), 'Сделка', client.id, author.id, direction.id, now()
          FROM client, author, direction RETURNING id
        ), employee AS (
          INSERT INTO employees (id, full_name, updated_at)
          VALUES (gen_random_uuid(), 'Исполнитель', now()) RETURNING id
        ), role AS (
          SELECT id FROM project_roles WHERE code = 'SMM'
        ), old AS (
          INSERT INTO project_assignments
            (id, deal_id, employee_id, project_role_id, stage, valid_from,
             valid_to, end_reason, updated_at)
          SELECT gen_random_uuid(), deal.id, employee.id, role.id, 'PRELIMINARY',
            DATE '2026-11-01', DATE '2026-11-10', 'REPLACED', now()
          FROM deal, employee, role RETURNING id, deal_id, employee_id, project_role_id
        ), next AS (
          INSERT INTO project_assignments
            (id, deal_id, employee_id, project_role_id, stage, valid_from, updated_at)
          SELECT gen_random_uuid(), old.deal_id, old.employee_id, old.project_role_id,
            'PRELIMINARY', DATE '2026-11-10', now()
          FROM old RETURNING id
        )
        SELECT old.id AS old, next.id AS next FROM old, next
      `;
      if (!row) throw new Error('legacy assignments were not inserted');
      await prisma.$executeRaw`
        UPDATE project_assignments
        SET replaced_by_assignment_id = ${row.next}::uuid
        WHERE id = ${row.old}::uuid
      `;
      applyMigrations(database.url);
      const rows = await prisma.projectAssignment.findMany({
        where: { id: { in: [row.old, row.next] } },
        select: {
          id: true,
          endReason: true,
          endComment: true,
          paymentTermId: true,
        },
      });
      expect(rows).toEqual(
        expect.arrayContaining([
          {
            id: row.old,
            endReason: 'REPLACED',
            endComment: 'Причина не записана: замена до обязательной причины',
            paymentTermId: null,
          },
          {
            id: row.next,
            endReason: null,
            endComment: null,
            paymentTermId: null,
          },
        ]),
      );
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция отрезков условий назначения', () => {
  it('у назначения со ставкой — один отрезок с начала участия, без ставки отрезков нет', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'assignment_term_segments' });
      const { project, paymentTerm } = await createSnapshotProject(prisma);
      await createSnapshotProject(prisma);
      const pinned = await prisma.projectAssignment.findFirstOrThrow({
        where: { projectId: project.id },
      });
      await prisma.projectAssignment.update({
        where: { id: pinned.id },
        data: { paymentTermId: paymentTerm.id },
      });
      applyMigrations(database.url);
      expect(
        await prisma.projectAssignmentTerm.findMany({
          select: { assignmentId: true, paymentTermId: true, validFrom: true },
        }),
      ).toEqual([
        {
          assignmentId: pinned.id,
          paymentTermId: paymentTerm.id,
          validFrom: pinned.validFrom,
        },
      ]);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция пункта стратсессии и событий на целый день', () => {
  it('проведённая стратсессия становится пунктом «Проведена», события остаются по времени', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'strategy_sessions_all_day' });
      const [row] = await prisma.$queryRaw<
        { project: string; idle: string; author: string; held: string }[]
      >`
        WITH author AS (
          INSERT INTO users (id, email, password_hash, full_name, updated_at)
          VALUES (gen_random_uuid(), 'strategy@example.test', 'x', 'Маркетолог', now())
          RETURNING id
        ), client AS (
          INSERT INTO clients (id, name, updated_at)
          VALUES (gen_random_uuid(), 'Клиент', now()) RETURNING id
        ), direction AS (
          SELECT id FROM directions WHERE code = 'QAITADAN'
        ), deals AS (
          INSERT INTO deals (id, title, client_id, responsible_user_id, direction_id, updated_at)
          SELECT gen_random_uuid(), 'Сделка ' || n, client.id, author.id, direction.id, now()
          FROM client, author, direction, generate_series(1, 2) n
          RETURNING id, client_id, direction_id, title
        ), projects AS (
          INSERT INTO projects (id, client_id, deal_id, direction_id, responsible_user_id, name, updated_at)
          SELECT gen_random_uuid(), d.client_id, d.id, d.direction_id,
            CASE WHEN d.title = 'Сделка 1' THEN (SELECT id FROM author) END, d.title, now()
          FROM deals d
          RETURNING id, client_id, responsible_user_id
        ), cancelled AS (
          INSERT INTO events (id, type, status, project_id, client_id, title, starts_at,
            cancel_reason, created_by_id, updated_by_id, created_at, updated_at)
          SELECT gen_random_uuid(), 'STRATEGY_SESSION', 'CANCELLED', p.id, p.client_id, 'Первая',
            TIMESTAMPTZ '2026-11-01 10:00+05', 'Перенос', p.responsible_user_id,
            p.responsible_user_id, TIMESTAMPTZ '2026-10-20 10:00+05', now()
          FROM projects p WHERE p.responsible_user_id IS NOT NULL
          RETURNING id
        ), held AS (
          INSERT INTO events (id, type, status, project_id, client_id, title, starts_at,
            approved_by_id, approved_at, created_by_id, updated_by_id, created_at, updated_at)
          SELECT gen_random_uuid(), 'STRATEGY_SESSION', 'COMPLETED', p.id, p.client_id, 'Вторая',
            TIMESTAMPTZ '2026-11-10 10:00+05', p.responsible_user_id, now(),
            p.responsible_user_id, p.responsible_user_id, TIMESTAMPTZ '2026-10-25 10:00+05', now()
          FROM projects p WHERE p.responsible_user_id IS NOT NULL
          RETURNING id
        )
        SELECT
          (SELECT id FROM projects WHERE responsible_user_id IS NOT NULL) AS project,
          (SELECT id FROM projects WHERE responsible_user_id IS NULL) AS idle,
          (SELECT id FROM author) AS author,
          (SELECT id FROM held) AS held
        FROM cancelled
      `;
      if (!row) throw new Error('legacy strategy sessions were not inserted');
      applyMigrations(database.url);
      const sessions = await prisma.projectStrategySession.findMany();
      expect(sessions).toEqual([
        expect.objectContaining({
          projectId: row.project,
          status: 'HELD',
          ownerUserId: row.author,
          eventId: row.held,
          heldById: row.author,
        }),
      ]);
      expect(sessions[0]?.heldAt).toBeInstanceOf(Date);
      expect(await prisma.event.count({ where: { allDay: true } })).toBe(0);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция связи КП с расчётом', () => {
  it('сохраняет отправленное КП, цены и позиции без придуманной привязки к расчёту', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'proposal_calculation_source' });
      const user = await createUser(prisma);
      const client = await createClient(prisma);
      const deal = await createDeal(prisma, {
        clientId: client.id,
        responsibleUserId: user.id,
      });
      const [before] = await prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO proposals (id, deal_id, version_no, kind, status, total_amount, locked_at, updated_at)
        VALUES (gen_random_uuid(), ${deal.id}::uuid, 1, 'FINAL', 'DRAFT', 123456.78, NULL, now()) RETURNING id`;
      if (!before) throw new Error('pre-migration proposal missing');
      await prisma.$executeRaw`
        INSERT INTO proposal_items (id, proposal_id, line_no, source, name, billing_type, quantity, unit_price, total_price)
        VALUES (gen_random_uuid(), ${before.id}::uuid, 1, 'MANUAL', 'Исторический состав', 'MONTHLY', 1, 123456.78, 123456.78)`;
      await prisma.$executeRaw`UPDATE proposals SET status = 'SENT', locked_at = now() WHERE id = ${before.id}::uuid`;
      applyMigrations(database.url);
      const after = await prisma.proposal.findUniqueOrThrow({
        where: { id: before.id },
        include: { items: true },
      });
      expect(after).toMatchObject({
        status: 'SENT',
        sourceCalculationId: null,
        versionNo: 1,
      });
      expect(after.totalAmount.toFixed(2)).toBe('123456.78');
      expect(after.items).toHaveLength(1);
      expect(after.items[0]?.name).toBe('Исторический состав');
      expect(after.items[0]?.totalPrice.toFixed(2)).toBe('123456.78');
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция документооборота', () => {
  it('сохраняет прежние файлы, состав и сумму редакции договора', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'document_workflow' });
      const client = await createClient(prisma);
      const owner = await createUser(prisma);
      const deal = await createDeal(prisma, {
        clientId: client.id,
        responsibleUserId: owner.id,
      });
      const head = await prisma.contract.create({
        data: { dealId: deal.id, clientId: client.id, number: 'OLD-DOCUMENT' },
        select: { id: true },
      });
      const version = await prisma.contractVersion.create({
        data: {
          contractId: head.id,
          dealId: deal.id,
          versionNo: 1,
          amount: '123456.78',
          items: {
            create: {
              lineNo: 1,
              source: 'MANUAL',
              name: 'Исходная позиция',
              billingType: 'MONTHLY',
              quantity: '1',
              unitPrice: '123456.78',
              totalPrice: '123456.78',
            },
          },
        },
        select: { id: true },
      });
      // Колонки документа до последующих миграций
      const kept = {
        id: true,
        type: true,
        fileName: true,
        storageKey: true,
        dealId: true,
        contractVersionId: true,
        createdAt: true,
      } as const;
      const document = await prisma.document.create({
        data: {
          type: 'CONTRACT',
          fileName: 'old.pdf',
          storageKey: 'private/old.pdf',
          dealId: deal.id,
          contractVersionId: version.id,
        },
        select: kept,
      });
      applyMigrations(database.url);
      const after = await prisma.contractVersion.findUniqueOrThrow({
        where: { id: version.id },
        include: { items: true },
      });
      expect(after.templateVersionId).toBeNull();
      expect(after.amount.toFixed(2)).toBe('123456.78');
      expect(after.items[0]?.name).toBe('Исходная позиция');
      expect(
        await prisma.document.findUniqueOrThrow({
          where: { id: document.id },
          select: kept,
        }),
      ).toEqual(document);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
describe('Миграция версий результата и снимка приёмки задач', () => {
  it('сданной ранее задаче создаёт версию 1, приёмка ссылается на неё с тем же объёмом', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'task_results_volumes' });
      const f = await createProjectWithoutTerms(prisma);
      const author = f.project.createdById;
      if (!author) throw new Error('No author');
      const [period] = await prisma.$queryRaw<[{ id: string }]>`
        SELECT id FROM project_periods WHERE project_id = ${f.project.id}::uuid LIMIT 1`;
      const [unit] = await prisma.$queryRaw<[{ id: string }]>`
        SELECT id FROM work_units ORDER BY code LIMIT 1`;
      const [task] = await prisma.$queryRaw<[{ id: string }]>`
        INSERT INTO tasks (id, title, project_id, project_period_id, work_unit_id, planned_volume,
          assignee_employee_id, assigner_user_id, created_by_id, updated_by_id, updated_at)
        VALUES (gen_random_uuid(), 'Старая задача', ${f.project.id}::uuid, ${period.id}::uuid,
          ${unit.id}::uuid, 3, ${f.employee.id}::uuid, ${author}::uuid, ${author}::uuid, ${author}::uuid, now())
        RETURNING id`;
      const at = new Date('2026-12-01T10:00:00Z');
      await prisma.$transaction([
        prisma.$executeRaw`UPDATE tasks SET status = 'IN_PROGRESS' WHERE id = ${task.id}::uuid`,
        prisma.$executeRaw`UPDATE tasks SET status = 'ON_REVIEW', submitted_at = ${at} WHERE id = ${task.id}::uuid`,
        prisma.$executeRaw`INSERT INTO task_status_history (id, task_id, seq_no, from_status, to_status, changed_by_id, changed_at)
          VALUES (gen_random_uuid(), ${task.id}::uuid, 1, 'IN_PROGRESS', 'ON_REVIEW', ${author}::uuid, ${at})`,
        prisma.$executeRaw`UPDATE tasks SET status = 'ACCEPTED', accepted_at = ${at} WHERE id = ${task.id}::uuid`,
        prisma.$executeRaw`INSERT INTO task_acceptances (id, task_id, employee_id, accepted_by_id, accepted_at,
            accepted_volume, work_unit_id, project_period_id)
          VALUES (gen_random_uuid(), ${task.id}::uuid, ${f.employee.id}::uuid, ${author}::uuid, ${at},
            2.5, ${unit.id}::uuid, ${period.id}::uuid)`,
      ]);
      applyMigrations(database.url);
      const submission = await prisma.taskSubmission.findFirstOrThrow({
        where: { taskId: task.id },
      });
      expect(submission).toMatchObject({
        seqNo: 1,
        employeeId: f.employee.id,
        submittedById: author,
        submittedAt: at,
      });
      expect(submission.quantity.toFixed(3)).toBe('2.500');
      expect(submission.result).toMatch(/Перенесено миграцией/);
      const acceptance = await prisma.taskAcceptance.findFirstOrThrow({
        where: { taskId: task.id },
      });
      expect(acceptance.submissionId).toBe(submission.id);
      expect(acceptance.acceptedVolume.toFixed(3)).toBe('2.500');
      expect(acceptance.assignmentId).toBeNull();
      expect(acceptance.paymentTermId).toBeNull();
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
describe('Миграция выездов задач', () => {
  it('прежние события остаются без задачи, выезд без задачи и согласующего база не примет', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'task_shoots' });
      const f = await createProjectWithoutTerms(prisma);
      const author = f.project.createdById;
      if (!author) throw new Error('No author');
      const [event] = await prisma.$queryRaw<[{ id: string }]>`
        INSERT INTO events (id, type, title, project_id, client_id, starts_at,
          created_by_id, updated_by_id, updated_at)
        VALUES (gen_random_uuid(), 'STRATEGY_SESSION', 'Стратсессия', ${f.project.id}::uuid,
          ${f.project.clientId}::uuid, now(), ${author}::uuid, ${author}::uuid, now())
        RETURNING id`;
      applyMigrations(database.url);
      expect(
        await prisma.event.findUniqueOrThrow({ where: { id: event.id } }),
      ).toMatchObject({
        type: 'STRATEGY_SESSION',
        taskId: null,
        approverUserId: null,
      });
      await expect(
        prisma.$executeRaw`UPDATE events SET approver_user_id = ${author}::uuid WHERE id = ${event.id}::uuid`,
      ).rejects.toThrow(/ck_events_shoot/);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
describe('Миграция системных задач стратсессии', () => {
  it('проведённому пункту создаёт принятую задачу организатора с историей', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'strategy_session_tasks' });
      const f = await createProjectWithoutTerms(prisma);
      const owner = f.project.createdById;
      if (!owner) throw new Error('No author');
      await prisma.$executeRaw`UPDATE employees SET user_id = ${owner}::uuid WHERE id = ${f.employee.id}::uuid`;
      const held = new Date('2026-12-05T10:00:00Z');
      const [event] = await prisma.$queryRaw<[{ id: string }]>`
        INSERT INTO events (id, type, title, project_id, client_id, starts_at,
          created_by_id, updated_by_id, updated_at)
        VALUES (gen_random_uuid(), 'STRATEGY_SESSION', 'Стратсессия', ${f.project.id}::uuid,
          ${f.project.clientId}::uuid, ${held}, ${owner}::uuid, ${owner}::uuid, now())
        RETURNING id`;
      await prisma.$executeRaw`
        INSERT INTO project_strategy_sessions (project_id, status, owner_user_id, event_id,
          held_at, held_by_id, updated_at)
        VALUES (${f.project.id}::uuid, 'HELD', ${owner}::uuid, ${event.id}::uuid, ${held},
          ${owner}::uuid, now())`;
      applyMigrations(database.url);
      const task = await prisma.task.findFirstOrThrow({
        where: { projectId: f.project.id, type: 'STRATEGY_SESSION' },
        include: { acceptance: true, history: { orderBy: { seqNo: 'asc' } } },
      });
      expect(task).toMatchObject({
        status: 'ACCEPTED',
        assignerUserId: owner,
        assigneeEmployeeId: f.employee.id,
        acceptedAt: held,
      });
      expect(task.acceptance?.acceptedVolume.toFixed(3)).toBe('0.000');
      expect(task.history.map((h) => h.toStatus)).toEqual([
        'ASSIGNED',
        'IN_PROGRESS',
        'ON_REVIEW',
        'ACCEPTED',
      ]);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
describe('Миграция отмены выездов', () => {
  it('прежний выезд сохраняется; после отмены можно новый, двух действующих нельзя', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'shoot_cancel' });
      const f = await createProjectWithoutTerms(prisma);
      const author = f.project.createdById;
      if (!author) throw new Error('No author');
      const [task] = await prisma.$queryRaw<[{ id: string }]>`
        INSERT INTO tasks (id, title, project_id, assignee_employee_id, assigner_user_id,
          created_by_id, updated_by_id, updated_at)
        VALUES (gen_random_uuid(), 'Съёмка', ${f.project.id}::uuid, ${f.employee.id}::uuid,
          ${author}::uuid, ${author}::uuid, ${author}::uuid, now())
        RETURNING id`;
      const shoot = () => prisma.$queryRaw<[{ id: string }]>`
        INSERT INTO events (id, type, title, project_id, client_id, task_id, approver_user_id,
          starts_at, created_by_id, updated_by_id, updated_at)
        VALUES (gen_random_uuid(), 'SHOOT', 'Выезд', ${f.project.id}::uuid,
          ${f.project.clientId}::uuid, ${task.id}::uuid, ${author}::uuid, now(),
          ${author}::uuid, ${author}::uuid, now())
        RETURNING id`;
      const [first] = await shoot();
      applyMigrations(database.url);
      expect(
        await prisma.event.findUniqueOrThrow({ where: { id: first.id } }),
      ).toMatchObject({ taskId: task.id, status: 'PLANNED' });
      await expect(shoot()).rejects.toThrow(/23505/);
      await prisma.$executeRaw`UPDATE events SET status = 'CANCELLED', cancel_reason = 'Дождь' WHERE id = ${first.id}::uuid`;
      await shoot();
      expect(await prisma.event.count({ where: { taskId: task.id } })).toBe(2);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
describe('Миграция сдачи за исполнителя', () => {
  it('прежние версии остаются сданными самим исполнителем, пустое основание база не примет', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'submission_on_behalf' });
      const base = await createProjectWithoutTerms(prisma);
      if (!base.project.createdById) throw new Error('No author');
      const f = { ...base, author: base.project.createdById };
      const task = await prisma.task.create({
        data: {
          title: 'Задача',
          projectId: f.project.id,
          assigneeEmployeeId: f.employee.id,
          assignerUserId: f.author,
          createdById: f.author,
          updatedById: f.author,
        },
      });
      await prisma.$executeRaw`UPDATE tasks SET status = 'IN_PROGRESS' WHERE id = ${task.id}::uuid`;
      const at = new Date('2026-12-05T10:00:00Z');
      await prisma.$executeRaw`UPDATE tasks SET status = 'ON_REVIEW', submitted_at = ${at} WHERE id = ${task.id}::uuid`;
      await prisma.$executeRaw`
        INSERT INTO task_submissions (id, task_id, seq_no, employee_id, submitted_by_id, submitted_at, result, quantity)
        VALUES (gen_random_uuid(), ${task.id}::uuid, 1, ${f.employee.id}::uuid, ${f.author}::uuid, ${at}, 'Готово', 0)`;
      applyMigrations(database.url);
      const [version] = await prisma.taskSubmission.findMany({
        where: { taskId: task.id },
      });
      expect(version?.onBehalfReason).toBeNull();
      await expect(
        prisma.$executeRaw`
          INSERT INTO task_submissions (id, task_id, seq_no, employee_id, submitted_by_id, submitted_at, result, quantity, on_behalf_reason)
          VALUES (gen_random_uuid(), ${task.id}::uuid, 2, ${f.employee.id}::uuid, ${f.author}::uuid, ${at}, 'Ещё', 0, ' ')`,
      ).rejects.toThrow(/ck_task_submissions_on_behalf/);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
describe('Миграция расчётных периодов начислений', () => {
  it('прежним месяцам создаёт открытый расчётный период; строки сохраняются, выплаченных и сторно быть не должно', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'accrual_periods' });
      const f = await createProjectWithoutTerms(prisma);
      const author = f.project.createdById;
      if (!author) throw new Error('No author');
      const [row] = await prisma.$queryRaw<[{ id: string }]>`
        INSERT INTO accruals (id, employee_id, kind, accrual_month, amount, currency, amount_kzt,
          idempotency_key, comment, created_by_id, updated_at)
        VALUES (gen_random_uuid(), ${f.employee.id}::uuid, 'MANUAL', '2026-11-01', 100, 'KZT', 100,
          'legacy-manual', 'Ручное', ${author}::uuid, now())
        RETURNING id`;
      applyMigrations(database.url);
      const period = await prisma.accrualPeriod.findUniqueOrThrow({
        where: { month: new Date('2026-11-01') },
      });
      expect(period.status).toBe('OPEN');
      const accrual = await prisma.accrual.findUniqueOrThrow({
        where: { id: row.id },
      });
      expect(accrual).toMatchObject({ status: 'DRAFT', kind: 'MANUAL' });
      expect(accrual.amount?.toString()).toBe('100');
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция условий оплаты AdWave (ТЗ 2.1)', () => {
  it('прежние назначения получают долю 100 % без источника передачи; флаг оплаты — только у AdWave', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'adwave_pay_schemes' });
      const f = await createProjectWithoutTerms(prisma);
      const [before] = await prisma.$queryRaw<
        [{ id: string; valid_from: Date }]
      >`SELECT id, valid_from FROM project_assignments
        WHERE project_id = ${f.project.id}::uuid`;
      applyMigrations(database.url);
      const after = await prisma.projectAssignment.findUniqueOrThrow({
        where: { id: before.id },
      });
      expect(after.sharePercent.toString()).toBe('100');
      expect(after.transferSourceId).toBeNull();
      expect(after.validFrom).toEqual(before.valid_from);
      expect(await prisma.adwaveAssignmentRate.count()).toBe(0);
      const directions = await prisma.direction.findMany({
        select: { code: true, adwavePay: true },
        orderBy: { sortOrder: 'asc' },
      });
      expect(directions).toEqual([
        { code: 'QAITADAN', adwavePay: false },
        { code: 'ADWAVE', adwavePay: true },
      ]);
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция правил оплаты Production (ТЗ 3.1)', () => {
  it('прежние ставки остаются за договорный период и без процента, суммы не меняются', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'commission_scheme' });
      const f = await createProjectWithoutTerms(prisma);
      const [specialization] = await prisma.$queryRaw<[{ id: string }]>`
        SELECT id FROM specializations WHERE code = 'VIDEO_EDITOR'`;
      await prisma.$executeRaw`
        INSERT INTO payment_terms (id, employee_id, scheme, fixed_amount, per_project_amount, comment, valid_from, updated_at)
        VALUES
          (gen_random_uuid(), ${f.employee.id}::uuid, 'FIXED', 300000, NULL, NULL, '2026-01-01', now()),
          (gen_random_uuid(), ${f.employee.id}::uuid, 'PER_PROJECT', NULL, 80000, NULL, '2026-01-01', now()),
          (gen_random_uuid(), ${f.employee.id}::uuid, 'MANUAL', NULL, NULL, 'По договорённости', '2026-01-01', now())`;
      await prisma.$executeRaw`
        INSERT INTO role_rate_cards (id, specialization_id, scheme, rate_per_project, valid_from, reason, updated_at)
        VALUES (gen_random_uuid(), ${specialization.id}::uuid, 'PER_PROJECT', 80000, '2026-01-01', 'Прежняя', now())`;
      applyMigrations(database.url);
      const terms = await prisma.paymentTerm.findMany({
        where: { employeeId: f.employee.id },
        orderBy: { scheme: 'asc' },
      });
      const usual = {
        rateBasis: 'CONTRACT_PERIOD',
        payPercentSource: 'NOT_APPLIED',
        overLimitRule: null,
        commissionPercent: null,
      };
      expect(terms).toMatchObject([
        { scheme: 'FIXED', rateBasis: null, payPercentSource: null },
        { scheme: 'PER_PROJECT', ...usual },
        { scheme: 'MANUAL', ...usual },
      ]);
      expect(terms[1]?.perProjectAmount?.toFixed(2)).toBe('80000.00');
      expect(terms.map(({ version }) => version)).toEqual([1, 1, 1]);
      expect(await prisma.roleRateCard.findFirstOrThrow()).toMatchObject({
        ...usual,
        tierBasis: 'VOLUME',
      });
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});

describe('Миграция запусков расчёта Production (ТЗ 3.2)', () => {
  it('утверждённая ставка за проект получает новый ключ и остаётся одна, сумма не меняется', async () => {
    const database = await createEmptyDatabase();
    const prisma = new PrismaClient({ datasourceUrl: database.url });
    try {
      applyMigrations(database.url, { before: 'payroll_accrual_codes' });
      const f = await createProjectWithoutTerms(prisma);
      const author = f.project.createdById;
      if (!author) throw new Error('No author');
      const assignment = await prisma.projectAssignment.findFirstOrThrow({
        where: { projectId: f.project.id },
      });
      const period = await prisma.projectPeriod.findFirstOrThrow({
        where: { projectId: f.project.id },
      });
      await prisma.$executeRaw`
        INSERT INTO accrual_periods (month, updated_at) VALUES ('2026-11-01', now())`;
      await prisma.$executeRaw`
        INSERT INTO accruals (id, employee_id, project_id, project_period_id, assignment_id, kind,
          status, accrual_month, amount, currency, amount_kzt, idempotency_key, created_by_id,
          approved_by_id, approved_at, basis_confirmed_by_id, basis_confirmed_at, updated_at)
        VALUES (gen_random_uuid(), ${f.employee.id}::uuid, ${f.project.id}::uuid,
          ${period.id}::uuid, ${assignment.id}::uuid, 'PROJECT_RATE', 'APPROVED', '2026-11-01',
          70000, 'KZT', 70000, ${`project:${assignment.id}:2026-11`}, ${author}::uuid,
          ${author}::uuid, now(), ${author}::uuid, now(), now())`;
      applyMigrations(database.url);
      const [row, ...others] = await prisma.accrual.findMany();
      expect(others).toEqual([]);
      const from = assignment.validFrom.toISOString().slice(0, 10);
      expect(row).toMatchObject({
        status: 'APPROVED',
        segmentFrom: assignment.validFrom,
        idempotencyKey: `project:${assignment.id}:${period.id}:${from}:2026-11`,
      });
      expect(row?.amount?.toFixed(2)).toBe('70000.00');
    } finally {
      await prisma.$disconnect();
      await database.drop();
    }
  });
});
