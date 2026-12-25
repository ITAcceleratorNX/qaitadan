import { $Enums, Prisma, PrismaClient } from '@prisma/client';
import { DEFAULT_COMPLEXITY_SCALE } from '../../src/modules/directory/domain/complexity-scale';
import {
  SYSTEM_PROJECT_ROLES,
  TEAM_ASSIGNMENT_MODES,
} from '../../src/modules/directory/domain/direction-policy';
import {
  ENUM_LABELS,
  enumCodes,
} from '../../src/modules/directory/domain/enum-labels';
import { type TestDatabase, createTestDatabase } from '../support/database';

type LabelName = keyof typeof ENUM_LABELS;
/** Готовность к расчёту вычисляется при чтении: в БД этих значений нет (ADR-35 п. 8). */
const COMPUTED: readonly LabelName[] = [
  'payrollComponent',
  'payrollReadiness',
  'payrollGap',
];
const databaseEnum = (name: LabelName) =>
  Reflect.get(
    $Enums,
    name.replace(/^./, (first) => first.toUpperCase()),
  ) as object | undefined;

describe('Значения в коде и в БД совпадают', () => {
  it.each(
    (Object.keys(ENUM_LABELS) as LabelName[]).filter(
      (name) => !COMPUTED.includes(name),
    ),
  )('%s: у каждого значения есть подпись', (name) => {
    expect(enumCodes(name).sort()).toEqual(
      Object.values(databaseEnum(name) ?? {}).sort(),
    );
  });

  // Начнут хранить в БД — перечень должен попасть под сверку выше
  it.each(COMPUTED)('%s: вычисляется и в БД не хранится', (name) => {
    expect(databaseEnum(name)).toBeUndefined();
  });

  it('способы назначения команды', () => {
    expect([...TEAM_ASSIGNMENT_MODES].sort()).toEqual(
      Object.values($Enums.TeamAssignmentMode).sort(),
    );
  });
});

/** Последний рубеж — ограничения БД: они действуют и в обход API. */
describe('Справочники: ограничения и начальные значения БД', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  it('шкала в миграции совпадает со шкалой для новых направлений', async () => {
    const levels = await prisma.projectComplexityLevel.findMany({
      select: { level: true, name: true },
      orderBy: [{ directionId: 'asc' }, { level: 'asc' }],
    });

    expect(levels).toEqual([
      ...DEFAULT_COMPLEXITY_SCALE,
      ...DEFAULT_COMPLEXITY_SCALE,
    ]);
  });

  it('все роли, на которые опирается код, созданы миграцией', async () => {
    const roles = await prisma.projectRole.findMany({ select: { code: true } });

    expect(roles.map(({ code }) => code).sort()).toEqual(
      [...SYSTEM_PROJECT_ROLES].sort(),
    );
  });

  it('у роли исполнителя есть специализация с тем же кодом (ТЗ №2, Т8)', async () => {
    const roles = await prisma.projectRole.findMany({
      select: { code: true, specialization: { select: { code: true } } },
    });

    expect(
      Object.fromEntries(
        roles.map(({ code, specialization }) => [
          code,
          specialization?.code ?? null,
        ]),
      ),
    ).toEqual({
      TARGETOLOGIST: 'TARGETOLOGIST',
      SMM: 'SMM',
      DESIGNER: 'DESIGNER',
      VIDEOGRAPHER: 'VIDEOGRAPHER',
      VIDEO_EDITOR: 'VIDEO_EDITOR',
      WEB_DEVELOPER: 'WEB_DEVELOPER',
      // Руководителям проекта специализация не нужна
      OPERATIONS_MARKETER: null,
      TEAM_LEAD: null,
      // Копирайтер AdWave: кандидаты — все исполнители направления
      COPYWRITER: null,
    });
  });

  it('специализацию с кодом нельзя отправить в архив даже в обход API', async () => {
    await expect(
      prisma.specialization.update({
        where: { code: 'SMM' },
        data: { isActive: false },
      }),
    ).rejects.toThrow('ck_specializations_system_active');
  });

  it.each<[string, Prisma.DirectionUpdateInput]>([
    ['ck_directions_code', { code: 'adwave' }],
    ['ck_directions_color', { color: '#12345G' }],
    ['ck_directions_contract_number_prefix', { contractNumberPrefix: 'A' }],
    ['ck_directions_prolongation_lead_days', { prolongationLeadDays: 0 }],
  ])('%s', async (constraint, data) => {
    await expect(
      prisma.direction.update({ where: { code: 'ADWAVE' }, data }),
    ).rejects.toThrow(constraint);
  });

  it.each([
    ['work_units', 'ck_work_units_code'],
    ['project_roles', 'ck_project_roles_code'],
    ['deal_loss_reasons', 'ck_deal_loss_reasons_code'],
    ['prolongation_refusal_reasons', 'ck_prolongation_refusal_reasons_code'],
  ])('%s: %s', async (table, constraint) => {
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "${table}" SET "code" = 'код'`),
    ).rejects.toThrow(constraint);
  });

  it.each([
    ['ck_complexity_level_range', 'SET "level" = 4'],
    ['ck_complexity_coefficient_positive', 'SET "coefficient" = 0'],
  ])('%s', async (constraint, change) => {
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "project_complexity_levels" ${change} WHERE "level" = 3`,
      ),
    ).rejects.toThrow(constraint);
  });

  it('у направления не может быть двух одинаковых уровней', async () => {
    await expect(
      prisma.$executeRawUnsafe(
        `UPDATE "project_complexity_levels" SET "level" = 2 WHERE "level" = 3`,
      ),
    ).rejects.toThrow('direction_id, level');
  });

  it.each<[string, string, string]>([
    ['ck_exchange_rates_currency', 'KZT', '1'],
    ['ck_exchange_rates_currency', 'usd', '1'],
    ['ck_exchange_rates_rate_positive', 'USD', '0'],
  ])('%s: %s, %s', async (constraint, currency, rateToKzt) => {
    await expect(
      prisma.exchangeRate.create({
        data: { currency, rateToKzt, rateDate: new Date('2026-12-01') },
      }),
    ).rejects.toThrow(constraint);
  });
});
