import { CATALOG } from '../../test/access-catalog';
import { describeRoleChanges } from './roleChanges';

const names = {
  catalog: CATALOG,
  direction: (id: string) => ({ d1: 'Adwave', d2: 'Qaitadan' })[id] ?? id,
};

describe('describeRoleChanges', () => {
  it('создание: режим направлений и права, без «было»', () => {
    expect(
      describeRoleChanges(
        {
          name: { from: null, to: 'Таргетолог' },
          isActive: { from: null, to: true },
          directionMode: { from: null, to: 'ALL' },
          grants: {
            from: null,
            to: [{ resource: 'clients', level: 'READ', scope: 'ALL' }],
          },
        },
        names,
      ),
    ).toEqual([
      'Направления: Во всех направлениях',
      'Появились права: Клиенты: только чтение, все записи',
    ]);
  });

  it('изменение: название, направления и права — что появилось, изменилось, пропало', () => {
    expect(
      describeRoleChanges(
        {
          name: { from: 'Менеджер', to: 'Аккаунт-менеджер' },
          directionMode: { from: 'ALL', to: 'FIXED' },
          directionIds: { from: ['d1'], to: ['d2'] },
          grants: {
            from: [
              { resource: 'clients', level: 'READ', scope: 'ALL' },
              { resource: 'compensation', level: 'READ', scope: 'SELF' },
            ],
            to: [
              { resource: 'clients', level: 'WRITE', scope: 'ALL' },
              { resource: 'requisites', level: 'READ', scope: 'RESPONSIBLE' },
            ],
          },
        },
        names,
      ),
    ).toEqual([
      'Название: «Менеджер» → «Аккаунт-менеджер»',
      'Направления: Во всех направлениях → В направлениях роли',
      'Добавлены направления: Qaitadan',
      'Убраны направления: Adwave',
      'Появились права: Реквизиты клиентов: только чтение, где ответственный',
      'Изменились права: Клиенты: только чтение, все записи → Клиенты: чтение и запись, все записи',
      'Пропали права: Ставки и условия оплаты: только чтение, только о себе',
    ]);
  });

  it('архив и восстановление; без каталога права — кодами', () => {
    expect(
      describeRoleChanges({ isActive: { from: true, to: false } }, names),
    ).toEqual(['Роль в архиве']);
    expect(
      describeRoleChanges(
        {
          isActive: { from: false, to: true },
          grants: {
            from: [],
            to: [{ resource: 'clients', level: 'READ', scope: 'ALL' }],
          },
        },
        { ...names, catalog: undefined },
      ),
    ).toEqual(['Роль восстановлена', 'Появились права: clients: read, all']);
  });
});
