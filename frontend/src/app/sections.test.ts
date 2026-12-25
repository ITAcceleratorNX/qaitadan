import {
  ADMIN,
  FINANCIER,
  OPERATIONS_DIRECTOR,
  SALES_HEAD,
  TEAM_LEAD,
} from '../test/profiles';
import { resolvePage } from './resolvePage';
import { allowsWith, visibleSections } from './allows';
import { menuTabs } from './GroupNav';

/** Меню профиля: «Раздел» или «Раздел: вкладка, вкладка». */
function menuOf(grants: Parameters<typeof allowsWith>[0]) {
  return visibleSections(allowsWith(grants)).map((section) =>
    section.tabs
      ? `${section.label}: ${menuTabs(section)
          .map((tab) => tab.label)
          .join(', ')}`
      : section.label,
  );
}

describe('меню по правам', () => {
  it('опер. директор видит все 11 разделов и все вкладки', () => {
    expect(menuOf(OPERATIONS_DIRECTOR)).toEqual([
      'Главная',
      'Продажи',
      'Клиенты',
      'Проекты: Проекты, Ожидают запуска, Подбор команды, Пролонгация',
      'Задачи',
      'Команда: Сотрудники, Загрузка',
      'Календарь',
      'Документы',
      'Финансы: Отчёты, Зарплата, Начисления, Экономика проектов, Настройки',
      'Справочники: Услуги, Пакеты, Направления, Единицы работ, Специализации, Ставки, Нормативы',
      'Настройки: Пользователи, Роли, Журнал доступов',
    ]);
  });

  it('финансист: «только ссылка для учёта» не открывает реестр проектов', () => {
    // Реестр отдал бы ему строки без названий, а карточка — пустую страницу
    expect(menuOf(FINANCIER).some((item) => item.startsWith('Проекты'))).toBe(
      false,
    );
    expect(menuOf(TEAM_LEAD)).toContain('Проекты: Проекты, Пролонгация');
  });

  it('финансист: финансовые настройки без реестра ставок и сотрудников-финансов', () => {
    expect(menuOf(FINANCIER)).toContain(
      'Финансы: Отчёты, Зарплата, Начисления, Настройки',
    );
    expect(menuOf(FINANCIER)).toContain(
      'Справочники: Услуги, Пакеты, Направления, Единицы работ, Специализации',
    );
  });

  it('ставки открывает только base_rates.read, а не compensation.read', () => {
    const compensationOnly = allowsWith([
      { permission: 'compensation.read', scope: 'ALL' },
    ]);
    expect(
      visibleSections(compensationOnly).find(
        ({ path }) => path === '/references',
      ),
    ).toBeUndefined();
    // Схемы оплаты AdWave (ТЗ 2.1) — в финансовых настройках, по тому же праву
    expect(menuOf([{ permission: 'base_rates.read', scope: 'ALL' }])).toEqual([
      'Главная',
      'Финансы: Настройки',
      'Справочники: Ставки',
    ]);
  });

  it('специализации — по employees.read, как их отдаёт backend', () => {
    expect(menuOf([{ permission: 'employees.read', scope: 'ALL' }])).toEqual([
      'Главная',
      'Команда: Сотрудники',
      'Справочники: Специализации',
    ]);
  });

  it('финансовые настройки — вкладка «Финансов», не отдельный пункт меню', () => {
    expect(
      menuOf([
        {
          permission: 'finance.parameters.read',
          scope: 'ALL',
        },
      ]),
    ).toEqual(['Главная', 'Финансы: Настройки']);
  });

  it('администратор — учётные записи и справочники, без сделок и денег', () => {
    expect(menuOf(ADMIN)).toEqual([
      'Главная',
      'Команда: Сотрудники',
      'Справочники: Услуги, Пакеты, Направления, Единицы работ, Специализации',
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
      // Реестр зарплаты AdWave — только по всему направлению, свои суммы — в карточке
      'Финансы: Начисления',
      'Справочники: Услуги, Пакеты, Направления, Единицы работ, Специализации',
    ]);
  });

  it('тимлид: проекты, календарь и загрузка своей команды', () => {
    expect(menuOf(TEAM_LEAD)).toEqual([
      'Главная',
      'Клиенты',
      'Проекты: Проекты, Пролонгация',
      'Задачи',
      'Команда: Сотрудники, Загрузка',
      'Календарь',
      'Документы',
      'Справочники: Услуги, Пакеты, Направления, Единицы работ, Специализации, Нормативы',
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

  it('карточка записи вкладки: /вкладка/<id>', () => {
    const id = '7d3b1f0e-2a4c-4f5b-9c1d-0e8f6a2b3c4d';
    expect(resolvePage(`/team/employees/${id}`, ops)).toMatchObject({
      kind: 'page',
      section: { label: 'Команда' },
      tab: { slug: 'employees' },
      recordId: id,
    });
    expect(resolvePage(`/team/employees/${id}/`, ops)).toMatchObject({
      recordId: id,
    });
    expect(resolvePage('/team/employees', ops)).not.toHaveProperty('recordId');
  });

  it('у вкладки без карточки, вложенного или странного id — 404', () => {
    expect(resolvePage('/settings/roles/42', ops)).toEqual({
      kind: 'not-found',
    });
    expect(resolvePage('/team/employees/1/2', ops)).toEqual({
      kind: 'not-found',
    });
    expect(resolvePage('/team/employees/%3Cscript%3E', ops)).toEqual({
      kind: 'not-found',
    });
  });

  it('карточка закрытой вкладки — 403', () => {
    expect(
      resolvePage(
        '/team/employees/abc',
        allowsWith([{ permission: 'workload.read', scope: 'TEAM' }]),
      ),
    ).toEqual({ kind: 'forbidden' });
  });

  it('финансы открывают первую доступную вкладку', () => {
    expect(resolvePage('/finance', allowsWith(FINANCIER))).toEqual({
      kind: 'redirect',
      to: '/finance/consolidated-report',
    });
    expect(
      resolvePage(
        '/finance',
        allowsWith([
          {
            permission: 'finance.parameters.read',
            scope: 'ALL',
          },
        ]),
      ),
    ).toEqual({ kind: 'redirect', to: '/finance/settings' });
  });

  it('вкладки одной группы открываются по своим адресам', () => {
    for (const slug of [
      'adwave-report',
      'production-report',
      'adwave-payroll',
      'production-payroll',
      'production-statements',
      'calendar',
    ])
      expect(resolvePage(`/finance/${slug}`, ops)).toMatchObject({
        kind: 'page',
        tab: { slug },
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

  it('карточка записи раздела без вкладок: /tasks/<id>', () => {
    const match = resolvePage('/tasks/t-1', ops);
    expect(match).toMatchObject({ kind: 'page', recordId: 't-1' });
    expect(resolvePage('/tasks/t-1/extra', ops)).toEqual({
      kind: 'not-found',
    });
    expect(resolvePage('/tasks/t-1', allowsWith([]))).toEqual({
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
