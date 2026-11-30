import { Role } from '@prisma/client';
import { ROLE_LEVELS } from './account-level';
import { needsDirections } from './role-assignment';

interface RoleInfo {
  readonly nameRu: string;
  readonly purpose: string;
}

/** Названия ролей для интерфейса. Права роли заданы отдельно, в role-grants.ts. */
const ROLE_INFO: Readonly<Record<Role, RoleInfo>> = {
  [Role.ADMIN]: {
    nameRu: 'Администратор',
    purpose:
      'Учётные записи тимлидов, маркетологов и исполнителей. Сделок и денег не видит.',
  },
  [Role.CEO]: {
    nameRu: 'CEO',
    purpose:
      'Видит всё. Согласует договоры, управляет учётными записями РОП и финансов.',
  },
  [Role.OPERATIONS_DIRECTOR]: {
    nameRu: 'Операционный директор',
    purpose: 'То же, что CEO, а также справочники и ставки.',
  },
  [Role.SALES_HEAD]: {
    nameRu: 'РОП',
    purpose: 'Свои сделки, их себестоимость и маржа, своя мотивация.',
  },
  [Role.SALES]: {
    nameRu: 'Менеджер по продажам',
    purpose: 'Доступ ещё не согласован.',
  },
  [Role.OPERATIONS_MARKETER]: {
    nameRu: 'Операционный маркетолог',
    purpose: 'Свои проекты: команда и задачи.',
  },
  [Role.TEAM_LEAD]: {
    nameRu: 'Тимлид',
    purpose: 'Свои проекты и задачи, загрузка и контакты своей команды.',
  },
  [Role.PERFORMER]: {
    nameRu: 'Исполнитель',
    purpose: 'Свои проекты, задачи и начисления.',
  },
  [Role.FINANCIER]: {
    nameRu: 'Финансист',
    purpose: 'Суммы сделок, договоры, начисления, счета и оплаты: просмотр.',
  },
  [Role.ACCOUNTANT]: {
    nameRu: 'Бухгалтер',
    purpose: 'То же, что финансист, а также подписание договоров.',
  },
  [Role.LAWYER]: {
    nameRu: 'Юрист',
    purpose: 'Доступ ещё не согласован.',
  },
};

export const ROLE_CATALOG = (Object.keys(ROLE_INFO) as Role[]).map((code) => ({
  code,
  ...ROLE_INFO[code],
  /** Кто выдаёт роль и управляет учётной записью с ней (account-management.ts). */
  level: ROLE_LEVELS[code],
  /** При выдаче роли нужно указать направления. */
  needsDirections: needsDirections(code),
}));
