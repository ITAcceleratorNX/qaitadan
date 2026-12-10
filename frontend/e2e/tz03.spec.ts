import { expect, test, type Page } from '@playwright/test';
import {
  PROFILES,
  expectLoaded,
  menu,
  shot,
  signIn,
  tabLinks,
  title,
  watchConsole,
} from './support';

/**
 * Frontend-ТЗ №3: справочники, карточка сотрудника и финансовый профиль на демо-данных
 * seed. Сценарии только читают данные: стенд можно прогонять повторно.
 */

const tabs = (page: Page) => page.getByRole('tablist');
const panel = (page: Page) => page.getByRole('tabpanel');

async function openEmployee(page: Page, fullName: string) {
  await page.goto('/team/employees');
  await page.getByRole('link', { name: fullName }).click();
  await expect(
    page.getByRole('heading', { level: 2, name: fullName }),
  ).toBeVisible();
  await expectLoaded(page);
}

async function openTab(page: Page, name: string) {
  await tabs(page).getByRole('tab', { name }).click();
  await expect(tabs(page).getByRole('tab', { name })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expectLoaded(page);
}

test('опер. директор: справочники ТЗ №3, карточка сотрудника и финансовый профиль', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.ops);

  // Справочники: все вкладки ТЗ №3 открываются и загружаются без ошибок
  for (const [slug, label] of [
    ['directions', 'Направления'],
    ['work-units', 'Единицы работ'],
    ['specializations', 'Специализации'],
    ['rates', 'Ставки'],
    ['norms', 'Нормативы'],
  ] as const) {
    await page.goto(`/references/${slug}`);
    await expect(title(page)).toHaveText('Справочники');
    await expect(
      tabLinks(page, 'Справочники').filter({ hasText: label }),
    ).toHaveAttribute('aria-current', 'page');
    await expectLoaded(page);
    await shot(page, `tz03-${slug}`);
  }
  // Демо-нормативы seed: базовые по специализации и по направлению
  const norms = page.getByRole('region', { name: 'Нормативы' });
  await expect(norms.getByRole('row', { name: /Монтажёр/ })).toHaveCount(2);
  await expect(norms.getByRole('row', { name: /Видеограф/ })).toContainText(
    'зависит от графика съёмок',
  );

  // Карточка сотрудника: вкладки, адрес вкладки переживает обновление страницы
  await openEmployee(page, 'Тимур Касымов');
  for (const name of ['Профиль', 'Нормативы', 'Оплата', 'История']) {
    await openTab(page, name);
  }
  await openTab(page, 'Оплата');
  await expect(page).toHaveURL(/\?tab=payment$/);
  await expect(
    panel(page).getByRole('region', { name: 'Версии условий' }),
  ).toBeVisible();
  await shot(page, 'tz03-employee-payment');
  await page.reload();
  await expect(tabs(page).getByRole('tab', { name: 'Оплата' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expectLoaded(page);
  await openTab(page, 'Нормативы');
  // Личный по направлению перекрывает базовый, нормы постов — базовые по направлению
  const applicable = panel(page).getByRole('region', {
    name: 'Применимые нормативы',
  });
  await expect(
    applicable.getByText('Индивидуальный по направлению'),
  ).toBeVisible();
  await expect(applicable.getByText('Базовый по направлению')).toBeVisible();
  await expect(
    panel(page).getByRole('region', { name: 'Версии личных нормативов' }),
  ).toBeVisible();
  await shot(page, 'tz03-employee-norms');

  // Финансовый профиль: значение на дату и история, выручку считает API.
  // У опер. директора только чтение: черновиков и кнопок правки нет
  await page.goto('/finance/settings');
  await expect(title(page)).toHaveText('Финансы');
  const onDate = page.getByRole('region', { name: 'Профиль на дату' });
  await expect(onDate.getByText('12 800 000 ₸')).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Версии профиля' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Черновики' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Новая версия' })).toHaveCount(
    0,
  );
  await expectLoaded(page);
  await shot(page, 'tz03-finance-settings');

  expect(consoleErrors()).toEqual([]);
});

test('CEO: черновики финансового профиля, новая версия со значениями действующей', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.ceo);
  await page.goto('/finance/settings');
  await expect(page.getByRole('region', { name: 'Черновики' })).toBeVisible();
  await expectLoaded(page);
  await shot(page, 'tz03-finance-ceo');

  // Окно закрывается без записи: стенд остаётся прежним
  await page.getByRole('button', { name: 'Новая версия' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новая версия профиля' });
  await expect(dialog.getByLabel(/Налоговая ставка/)).toHaveValue('3');
  await dialog.getByRole('button', { name: 'Отмена' }).click();
  await expect(dialog).toBeHidden();

  expect(consoleErrors()).toEqual([]);
});

test('РОП: оплата только своя, ставки и финансовый профиль закрыты', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.sales);

  await expect(menu(page).getByRole('link', { name: 'Финансы' })).toBeVisible();
  await page.goto('/finance/settings');
  await expect(title(page)).toHaveText('Ошибка 403');
  await page.goto('/references/rates');
  await expect(title(page)).toHaveText('Ошибка 403');

  // Чужая карточка — без вкладки «Оплата» и без сумм
  await openEmployee(page, 'Тимур Касымов');
  await expect(tabs(page).getByRole('tab', { name: 'Оплата' })).toHaveCount(0);
  await page.goto(`${page.url().split('?')[0] ?? ''}?tab=payment`);
  await expect(
    page.getByRole('heading', { level: 2, name: 'Тимур Касымов' }),
  ).toBeVisible();
  await expectLoaded(page);
  // Доступна только вкладка «Профиль»: полосы вкладок нет, адрес вкладку не открывает
  await expect(tabs(page)).toHaveCount(0);
  await expect(page.getByText('Штатный').first()).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Версии условий' }),
  ).toHaveCount(0);
  await shot(page, 'tz03-sales-employee');

  expect(consoleErrors()).toEqual([]);
});

test('тимлид Adwave: нормативы своей команды, оплата и финансы закрыты', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.lead);

  await openEmployee(page, 'Самал Ержанова');
  await openTab(page, 'Нормативы');
  const applicable = panel(page).getByRole('region', {
    name: 'Применимые нормативы',
  });
  await expect(applicable.getByText('Индивидуальный общий')).toBeVisible();
  await expect(applicable.getByText('Базовый по направлению')).toBeVisible();
  await expect(tabs(page).getByRole('tab', { name: 'Оплата' })).toHaveCount(0);
  await shot(page, 'tz03-lead-norms');

  await page.goto('/finance/settings');
  await expect(title(page)).toHaveText('Ошибка 403');

  expect(consoleErrors()).toEqual([]);
});
