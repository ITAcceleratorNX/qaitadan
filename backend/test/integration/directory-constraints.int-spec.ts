import { PrismaClient } from '@prisma/client';
import { type TestDatabase, createTestDatabase } from '../support/database';
import {
  createEmployee,
  createPackage,
  createPaymentTerm,
  createService,
  createSnapshotProject,
  createUser,
} from '../support/factories';

/** Последний рубеж — ограничения БД: они действуют и в обход API. */
describe('Каталог, сотрудники и условия оплаты: ограничения БД', () => {
  let database: TestDatabase;
  let prisma: PrismaClient;

  beforeAll(async () => {
    database = await createTestDatabase();
    prisma = new PrismaClient({ datasourceUrl: database.url });
    await createService(prisma);
    await createPackage(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await database.drop();
  });

  it.each([
    ['services', 'ck_services_unit_price_non_negative', '"unit_price" = -1'],
    ['packages', 'ck_packages_price_non_negative', '"price" = -0.01'],
    [
      'package_items',
      'ck_package_items_quantity_non_negative',
      '"quantity" = -1',
    ],
    [
      'package_items',
      'ck_package_items_unit_price_non_negative',
      '"unit_price" = -1',
    ],
    ['package_items', 'ck_package_items_source', '"service_id" = NULL'],
    ['specializations', 'ck_specializations_code', `"code" = 'код'`],
  ])('%s: %s', async (table, constraint, change) => {
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "${table}" SET ${change}`),
    ).rejects.toThrow(constraint);
  });

  it('услугу, которая есть в пакете, удалить нельзя', async () => {
    const pkg = await createPackage(prisma);
    const id = pkg.items[0]?.serviceId ?? '';

    await expect(prisma.service.delete({ where: { id } })).rejects.toThrow(
      'fk_package_items_service_id',
    );
  });

  describe('сотрудник', () => {
    const CONSENT = {
      consentGivenOn: new Date('2026-12-01'),
      consentBasis: 'WRITTEN',
    } as const;

    it.each([
      [{ consentGivenOn: CONSENT.consentGivenOn }],
      [{ consentBasis: CONSENT.consentBasis }],
      [{ consentDocumentRef: 'Договор' }],
    ])('отметка о согласии заполнена не полностью: %j', async (data) => {
      await expect(createEmployee(prisma, data)).rejects.toThrow(
        'ck_employees_consent',
      );
    });

    it('обезличенная карточка — архивная, без контактов и учётной записи', async () => {
      const anonymized = { anonymizedAt: new Date(), isActive: false };
      const user = await createUser(prisma);

      for (const data of [
        { isActive: true },
        { email: 'a@agency.kz' },
        { phone: '+7' },
        { notes: 'Заметка' },
        { userId: user.id },
        { ...CONSENT, consentDocumentRef: 'Договор' },
      ]) {
        await expect(
          createEmployee(prisma, { ...anonymized, ...data }),
        ).rejects.toThrow('ck_employees_anonymized');
      }
      await createEmployee(prisma, { ...anonymized, ...CONSENT });
    });
  });

  describe('условия оплаты', () => {
    it.each([
      ['ck_payment_terms_currency', { currency: 'kzt' }],
      ['ck_payment_terms_amounts_non_negative', { fixedAmount: '-1' }],
      ['ck_payment_terms_valid_period', { validTo: new Date('2025-12-31') }],
      ['ck_payment_terms_rate_rules', { rateBasis: 'MONTH' as const }],
      ['ck_payment_terms_commission', { commissionPercent: '5' }],
      [
        'ck_payment_terms_commission',
        {
          scheme: 'COMMISSION' as const,
          fixedAmount: null,
          commissionPercent: '100.01',
        },
      ],
      [
        'ck_payment_terms_scheme_fields',
        { scheme: 'COMMISSION' as const, commissionPercent: '5' },
      ],
      [
        'ck_payment_terms_rate_rules',
        {
          scheme: 'PER_PROJECT' as const,
          fixedAmount: null,
          perProjectAmount: '1000',
          overLimitRule: 'ACTUAL' as const,
        },
      ],
    ])('%s', async (constraint, data) => {
      const { id } = await createEmployee(prisma);

      await expect(createPaymentTerm(prisma, id, data)).rejects.toThrow(
        constraint,
      );
    });

    it('базовые условия не пересекаются даже на один день, у разных людей — могут', async () => {
      const { id } = await createEmployee(prisma);
      const other = await createEmployee(prisma);
      await createPaymentTerm(prisma, id, { validTo: new Date('2026-06-30') });

      await expect(
        createPaymentTerm(prisma, id, { validFrom: new Date('2026-06-30') }),
      ).rejects.toThrow('ex_payment_terms_salary_no_overlap');
      await createPaymentTerm(prisma, id, {
        validFrom: new Date('2026-07-01'),
      });
      await createPaymentTerm(prisma, other.id);
    });

    it('индивидуальные условия: только для своего назначения, вместе с базовыми и без пересечений', async () => {
      // У сотрудника проекта уже есть базовые условия
      const { project, employee } = await createSnapshotProject(prisma);
      const assignment = await prisma.projectAssignment.findFirstOrThrow({
        where: { projectId: project.id },
      });
      const other = await createEmployee(prisma);
      const individual = { assignmentId: assignment.id };

      await expect(
        createPaymentTerm(prisma, other.id, individual),
      ).rejects.toThrow('fk_payment_terms_assignment_employee');
      await createPaymentTerm(prisma, employee.id, individual);
      await expect(
        createPaymentTerm(prisma, employee.id, individual),
      ).rejects.toThrow('ex_payment_terms_individual_no_overlap');
    });

    it.each([
      [
        'ck_payment_term_tiers_volume',
        { fromVolume: '10', toVolume: '10', rate: '1' },
      ],
      ['ck_payment_term_tiers_volume', { fromVolume: '-1', rate: '1' }],
      [
        'ck_payment_term_tiers_rate_non_negative',
        { fromVolume: '0', rate: '-1' },
      ],
    ])('%s: %j', async (constraint, tier) => {
      const { id } = await createEmployee(prisma);
      const term = await createPaymentTerm(prisma, id);

      await expect(
        prisma.paymentTermTier.create({
          data: { paymentTermId: term.id, ...tier },
        }),
      ).rejects.toThrow(constraint);
    });
  });

  describe('базовые ставки ролей', () => {
    async function createCard(overrides: object = {}) {
      const role = await prisma.projectRole.findUniqueOrThrow({
        where: { code: 'SMM' },
      });
      return prisma.roleRateCard.create({
        data: {
          projectRoleId: role.id,
          baseSalary: '250000',
          plannedProjectsPerPerson: 5,
          ratePerProject: '50000',
          validFrom: new Date('2026-01-01'),
          reason: 'Тестовый тариф',
          ...overrides,
        },
      });
    }

    it.each([
      [
        'ck_role_rate_cards_amounts_non_negative',
        { plannedProjectsPerPerson: 0 },
      ],
      ['ck_role_rate_cards_amounts_non_negative', { baseSalary: '-1' }],
      ['ck_role_rate_cards_valid_period', { validTo: new Date('2025-12-31') }],
    ])('%s', async (constraint, data) => {
      await expect(createCard(data)).rejects.toThrow(constraint);
    });

    it('не пересекаются по срокам, в том числе общие для всех направлений', async () => {
      const direction = await prisma.direction.findUniqueOrThrow({
        where: { code: 'ADWAVE' },
      });
      await createCard();

      await createCard({ directionId: direction.id });
      await expect(createCard()).rejects.toThrow(
        'ex_role_rate_cards_no_overlap',
      );
    });
  });
});
