import {
  EmployeeCategory,
  PaymentScheme,
  type Prisma,
  Role,
} from '@prisma/client';

/**
 * Демо-команда для показа: у каждой роли своё меню и свои данные, на экране «Сотрудники» —
 * штатные и внешние, подрядчик-организация, разные схемы оплаты, сотрудник в архиве.
 * Люди вымышленные. Как и весь seed, только создаёт недостающее (demo-data.ts).
 */

/** Учётные записи демо-ролей, кроме созданных в demo-data.ts. Email — `${name}@qaitadan.local`. */
export const DEMO_ACCOUNTS: readonly {
  name: string;
  fullName: string;
  role: Role;
  directions?: readonly string[];
  isActive?: boolean;
}[] = [
  { name: 'ceo', fullName: 'Арман Жумабеков', role: Role.CEO },
  { name: 'finance', fullName: 'Гульнара Сейткали', role: Role.FINANCIER },
  { name: 'accountant', fullName: 'Жанар Омарова', role: Role.ACCOUNTANT },
  {
    name: 'marketer',
    fullName: 'Тимур Касымов',
    role: Role.OPERATIONS_MARKETER,
    directions: ['QAITADAN'],
  },
  {
    name: 'editor',
    fullName: 'Самал Ержанова',
    role: Role.PERFORMER,
    directions: ['ADWAVE'],
  },
  /** Отключённая учётная запись: видно статус и действие «Включить». */
  {
    name: 'former',
    fullName: 'Олжас Тулегенов',
    role: Role.TEAM_LEAD,
    directions: ['QAITADAN'],
    isActive: false,
  },
];

export interface DemoTeamMember {
  fullName: string;
  category: EmployeeCategory;
  isOrganization?: boolean;
  position: string;
  email: string;
  phone: string;
  /** Имя демо-учётной записи ответственного менеджера (ops, lead…). */
  manager: string | null;
  /** Имя демо-учётной записи самого сотрудника: только у штатных. */
  account?: string;
  specializations: readonly string[];
  /** Коды направлений. */
  directions: readonly string[];
  isActive?: boolean;
  paymentTerm: Pick<
    Prisma.PaymentTermCreateWithoutEmployeeInput,
    | 'scheme'
    | 'fixedAmount'
    | 'perProjectAmount'
    | 'unitRate'
    | 'workUnit'
    | 'comment'
  >;
}

export const DEMO_TEAM: readonly DemoTeamMember[] = [
  {
    fullName: 'Тимур Касымов',
    category: EmployeeCategory.STAFF,
    position: 'Операционный маркетолог',
    email: 'timur@example.com',
    phone: '+7 700 000 00 03',
    manager: 'ops',
    account: 'marketer',
    specializations: ['SMM'],
    directions: ['QAITADAN'],
    paymentTerm: { scheme: PaymentScheme.FIXED, fixedAmount: '350000.00' },
  },
  {
    fullName: 'Самал Ержанова',
    category: EmployeeCategory.STAFF,
    position: 'Монтажёр',
    email: 'samal@example.com',
    phone: '+7 700 000 00 04',
    manager: 'lead',
    account: 'editor',
    specializations: ['Монтажёр'],
    directions: ['ADWAVE'],
    paymentTerm: { scheme: PaymentScheme.FIXED, fixedAmount: '220000.00' },
  },
  {
    fullName: 'Данияр Абенов',
    category: EmployeeCategory.STAFF,
    position: 'Таргетолог',
    email: 'daniyar@example.com',
    phone: '+7 700 000 00 05',
    manager: 'lead',
    specializations: ['Таргетолог'],
    directions: ['ADWAVE'],
    paymentTerm: {
      scheme: PaymentScheme.FIXED_PLUS_PER_PROJECT,
      fixedAmount: '200000.00',
      perProjectAmount: '50000.00',
    },
  },
  {
    fullName: 'Камила Ахметжанова',
    category: EmployeeCategory.STAFF,
    position: 'SMM-специалист',
    email: 'kamila@example.com',
    phone: '+7 700 000 00 06',
    manager: 'ops',
    specializations: ['SMM', 'Контент'],
    directions: ['QAITADAN'],
    paymentTerm: { scheme: PaymentScheme.FIXED, fixedAmount: '230000.00' },
  },
  {
    fullName: 'Мадияр Сапаров',
    category: EmployeeCategory.FREELANCER,
    position: 'Видеограф',
    email: 'madiyar@example.com',
    phone: '+7 700 000 00 07',
    manager: null,
    specializations: ['Видеограф'],
    directions: ['QAITADAN', 'ADWAVE'],
    paymentTerm: {
      scheme: PaymentScheme.PER_UNIT,
      unitRate: '60000.00',
      workUnit: { connect: { code: 'SHOOTING_DAY' } },
    },
  },
  {
    fullName: 'Студия «Демо Веб»',
    category: EmployeeCategory.FREELANCER,
    isOrganization: true,
    position: 'Разработка сайтов',
    email: 'studio@example.com',
    phone: '+7 700 000 00 08',
    manager: null,
    specializations: ['Сайтолог'],
    directions: ['ADWAVE'],
    paymentTerm: {
      scheme: PaymentScheme.PER_PROJECT,
      perProjectAmount: '450000.00',
    },
  },
  {
    fullName: 'Ержан Муратов',
    category: EmployeeCategory.STAFF,
    position: 'Дизайнер',
    email: 'yerzhan@example.com',
    phone: '+7 700 000 00 09',
    manager: 'ops',
    specializations: ['Дизайнер'],
    directions: ['QAITADAN'],
    isActive: false,
    paymentTerm: {
      scheme: PaymentScheme.MANUAL,
      fixedAmount: '200000.00',
      comment: 'Оплата по договорённости за каждый макет',
    },
  },
];
