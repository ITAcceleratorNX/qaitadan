import {
  ADMIN,
  OPERATIONS_DIRECTOR,
  SALES_HEAD,
  TEAM_LEAD,
} from '../test/profiles';
import { allowsWith, resolvePage, visibleSections } from './sections';

/** Меню профиля: «Раздел» или «Раздел: вкладка, вкладка». */
function menuOf(grants: Parameters<typeof allowsWith>[0]) {
  return visibleSections(allowsWith(grants)).map(({ label, tabs }) =>
    tabs ? `${label}: ${tabs.map((tab) => tab.label).join(', ')}` : label,
  );
}

describe('меню по правам', () => {
  it('опер. директор видит все 11 разделов и все вкладки', () => {
    expect(menuOf(OPERATIONS_DIRECTOR)).toEqual([
      'Главная',
      'Продажи',
      'Клиенты',
      'Проекты',
      'Задачи',
      'Команда: Сотрудники, Загрузка',
      'Календарь',
      'Документы',
      'Финансы',
      'Справочники: Услуги, Пакеты, Ставки, Нормативы',
      'Настройки: Пользователи, Роли, Журнал доступов',
    ]);
  });

  it('администратор — учётные записи и справочники, без сделок и денег', () => {
    expect(menuOf(ADMIN)).toEqual([
      'Главная',
      'Команда: Сотрудники',
      'Справочники: Услуги, Пакеты',
      'Настройки: Пользователи, Роли, Журнал доступов',
    ]);
  });

  it('РОП: своя компенсация не открывает ставки ролей', () => {
    expect(menuOf(SALES_HEAD)).toEqual([
      'Главная',
      'Продажи',
      'Клиенты',
      'Задачи',
      'Команда: Сотрудники',
      'Документы',
      'Финансы',
      'Справочники: Услуги, Пакеты',
    ]);
  });

  it('тимлид: проекты, календарь и загрузка своей команды', () => {
    expect(menuOf(TEAM_LEAD)).toEqual([
      'Главная',
      'Клиенты',
      'Проекты',
      'Задачи',
      'Команда: Сотрудники, Загрузка',
      'Календарь',
      'Документы',
      'Справочники: Услуги, Пакеты, Нормативы',
    ]);
  });

  it('без прав меню пустое, даже Главной нет', () => {
    expect(menuOf([])).toEqual([]);
  });
});

describe('resolvePage', () => {
  const ops = allowsWith(OPERATIONS_DIRECTOR);

  it('раздел без вкладок', () => {
    expect(resolvePage('/sales', ops)).toMatchObject({
      kind: 'page',
      section: { label: 'Продажи' },
    });
    expect(resolvePage('/', ops)).toMatchObject({
      kind: 'page',
      section: { label: 'Главная' },
    });
  });

  it('косая черта в конце адреса не мешает', () => {
    expect(resolvePage('/clients/', ops)).toMatchObject({
      kind: 'page',
      section: { label: 'Клиенты' },
    });
  });

  it('раздел с вкладками открывает первую доступную', () => {
    expect(resolvePage('/team', ops)).toEqual({
      kind: 'redirect',
      to: '/team/employees',
    });
    expect(
      resolvePage(
        '/team',
        allowsWith([{ permission: 'workload.read', scope: 'TEAM' }]),
      ),
    ).toEqual({ kind: 'redirect', to: '/team/workload' });
  });

  it('вкладка', () => {
    expect(resolvePage('/settings/access-log', ops)).toMatchObject({
      kind: 'page',
      section: { label: 'Настройки' },
      tab: { label: 'Журнал доступов' },
    });
  });

  it('закрытый раздел или вкладка — 403', () => {
    const sales = allowsWith(SALES_HEAD);
    expect(resolvePage('/projects', sales)).toEqual({ kind: 'forbidden' });
    expect(resolvePage('/settings', sales)).toEqual({ kind: 'forbidden' });
    expect(resolvePage('/references/rates', sales)).toEqual({
      kind: 'forbidden',
    });
  });

  it('неизвестный адрес — 404', () => {
    expect(resolvePage('/deals', ops)).toEqual({ kind: 'not-found' });
    expect(resolvePage('/sales/42', ops)).toEqual({ kind: 'not-found' });
    expect(resolvePage('/team/specializations', ops)).toEqual({
      kind: 'not-found',
    });
    // Прежние адреса удалены без переадресации: система ещё не запущена
    expect(resolvePage('/directories/services', ops)).toEqual({
      kind: 'not-found',
    });
    expect(resolvePage('/salesman', ops)).toEqual({ kind: 'not-found' });
  });
});
