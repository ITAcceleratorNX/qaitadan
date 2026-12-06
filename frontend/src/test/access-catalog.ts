import type { AccessCatalogResponse } from '../shared/api/schema';

/** Кусок каталога доступа, как его отдаёт GET /access-catalog. */
export const CATALOG: AccessCatalogResponse = {
  sections: [
    { code: 'SALES', name: 'Продажи' },
    { code: 'MONEY', name: 'Деньги' },
  ],
  resources: [
    {
      code: 'clients',
      section: 'SALES',
      name: 'Клиенты',
      levels: [
        {
          code: 'READ',
          name: 'Только чтение',
          permissions: ['client.read'],
          scopes: ['ALL', 'RESPONSIBLE'],
          sensitive: false,
          requires: [],
        },
        {
          code: 'WRITE',
          name: 'Чтение и запись',
          permissions: ['client.read', 'client.write'],
          scopes: ['ALL', 'RESPONSIBLE'],
          sensitive: true,
          requires: [{ resource: 'requisites', level: 'READ' }],
        },
      ],
    },
    {
      code: 'requisites',
      section: 'SALES',
      name: 'Реквизиты клиентов',
      levels: [
        {
          code: 'READ',
          name: 'Только чтение',
          permissions: ['client.requisites.read'],
          scopes: ['ALL', 'RESPONSIBLE'],
          sensitive: true,
          requires: [],
        },
      ],
    },
    {
      code: 'compensation',
      section: 'MONEY',
      name: 'Ставки и условия оплаты',
      levels: [
        {
          code: 'READ',
          name: 'Только чтение',
          permissions: ['compensation.read'],
          scopes: ['ALL', 'SELF'],
          sensitive: true,
          requires: [],
        },
      ],
    },
  ],
  scopes: [
    { code: 'ALL', name: 'Все записи' },
    { code: 'RESPONSIBLE', name: 'Где ответственный' },
    { code: 'SELF', name: 'Только о себе' },
  ],
  directionModes: [
    { code: 'ALL', name: 'Во всех направлениях' },
    { code: 'FIXED', name: 'В направлениях роли' },
    { code: 'ON_ASSIGNMENT', name: 'Выбирают при выдаче' },
  ],
};
