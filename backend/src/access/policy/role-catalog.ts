import { Role } from '@prisma/client';
import { isPrivilegedRole } from './privileged-roles';

interface RoleInfo {
  readonly nameRu: string;
  readonly purpose: string;
}

/** Названия ролей для интерфейса. Права роли заданы отдельно, в role-grants.ts. */
const ROLE_INFO: Readonly<Record<Role, RoleInfo>> = {
  [Role.ADMIN]: {
    nameRu: 'Администратор',
    purpose:
      'Учётные записи, роли без доступа к деньгам и справочники. Денег не видит.',
  },
  [Role.CEO]: {
    nameRu: 'CEO',
    purpose: 'Все сделки, проекты и финансы агентства, направления, все роли.',
  },
  [Role.OPERATIONS_DIRECTOR]: {
    nameRu: 'Операционный директор',
    purpose: 'Все сделки, проекты, финансы, справочники и все роли.',
  },
  [Role.SALES_HEAD]: {
    nameRu: 'РОП',
    purpose: 'Все сделки и их финансы, назначение ответственных.',
  },
  [Role.SALES]: {
    nameRu: 'Менеджер по продажам',
    purpose: 'Свои сделки и их финансы.',
  },
  [Role.OPERATIONS_MARKETER]: {
    nameRu: 'Операционный маркетолог',
    purpose: 'Проекты, на которые назначен: команда, загрузка и задачи.',
  },
  [Role.TEAM_LEAD]: {
    nameRu: 'Тимлид',
    purpose: 'Проекты, загрузка и задачи своей команды.',
  },
  [Role.PERFORMER]: {
    nameRu: 'Исполнитель',
    purpose: 'Свои проекты, задачи и начисления.',
  },
  [Role.FINANCIER]: {
    nameRu: 'Финансист',
    purpose: 'Суммы сделок, договоры, начисления, счета и оплаты.',
  },
  [Role.ACCOUNTANT]: {
    nameRu: 'Бухгалтер',
    purpose: 'Подписание договоров, начисления, счета и оплаты.',
  },
  [Role.LAWYER]: {
    nameRu: 'Юрист',
    purpose: 'Просмотр и согласование договоров.',
  },
};

export const ROLE_CATALOG = (Object.keys(ROLE_INFO) as Role[]).map((code) => ({
  code,
  ...ROLE_INFO[code],
  /** Выдаёт только тот, у кого есть users.grant_privileged. */
  privileged: isPrivilegedRole(code),
}));
