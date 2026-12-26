import { expect, test, type Page } from '@playwright/test';
import {
  PROFILES,
  expectLoaded,
  shot,
  signIn,
  tabLinks,
  watchConsole,
} from './support';

/**
 * ТЗ проектов: реестр, карточки обоих направлений, очередь запуска, подбор и календарь
 * на демо-данных seed (DEMO-SNAPSHOT — Qaitadan, DEMO-ADWAVE — Adwave). Сценарии только
 * читают данные: стенд можно прогонять повторно. Изменения проверяют e2e-тесты API.
 */

const tabs = (page: Page) => page.getByRole('tablist');

async function openProject(page: Page, name: string) {
  await page.goto('/projects/list');
  await page.getByRole('searchbox', { name: 'Поиск по проектам' }).fill(name);
  await page.getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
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

test('опер. директор: проекты Qaitadan и Adwave, очередь запуска, подбор и календарь', async ({
  page,
}) => {
  const consoleErrors = watchConsole(page);
  await signIn(page, PROFILES.ops);

  await page.goto('/projects/list');
  await expectLoaded(page);
  await expect(tabLinks(page, 'Проекты')).toHaveText([
    'Проекты',
    'Ожидают запуска',
    'Подбор команды',
    'Пролонгация',
  ]);

  // Qaitadan: команда, объёмы и журнал; участник из seed — в составе
  await openProject(page, 'Демо-проект (снимки цен)');
  // Чат не имитируется (D10): без сохранённой ссылки — «Чат не подключён»
  await expect(page.getByText('Чат не подключён.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Добавить ссылку' }),
  ).toBeVisible();
  await openTab(page, 'Команда');
  await expect(
    page.getByRole('region', { name: 'Участники проекта', exact: true }),
  ).toContainText('Айгуль Нурланова');
  await shot(page, 'projects-qaitadan-team');
  await openTab(page, 'Объёмы');
  await expect(
    page.getByRole('region', { name: 'Объёмы', exact: true }),
  ).toBeVisible();
  await openTab(page, 'История');

  // Adwave: стратсессия не нужна — вкладки нет
  await openProject(page, 'Демо-проект Adwave (таргет)');
  await expect(
    tabs(page).getByRole('tab', { name: 'Стратсессия' }),
  ).toHaveCount(0);
  await openTab(page, 'Команда');
  await expect(
    page.getByRole('region', { name: 'Участники проекта', exact: true }),
  ).toContainText('Данияр Абенов');
  await shot(page, 'projects-adwave-team');

  for (const [slug, heading] of [
    ['launch', 'Ожидают запуска'],
    ['preliminary', 'Подбор команды'],
    ['prolongation', 'Пролонгация'],
  ] as const) {
    await page.goto(`/projects/${slug}`);
    await expect(
      tabLinks(page, 'Проекты').getByText(heading, { exact: true }),
    ).toHaveAttribute('aria-current', 'page');
    await expectLoaded(page);
  }

  await page.goto('/calendar');
  await expectLoaded(page);
  await expect(page.getByLabel('Только мои')).toBeChecked();
  await page.getByRole('button', { name: 'Месяц' }).click();
  await expectLoaded(page);
  await shot(page, 'calendar-month');

  expect(consoleErrors()).toEqual([]);
});

test('РОП не видит проекты после подписания: раздела нет в меню', async ({
  page,
}) => {
  await signIn(page, PROFILES.sales);
  await expect(
    page.getByRole('navigation', { name: 'Разделы' }).getByRole('link', {
      name: 'Проекты',
    }),
  ).toHaveCount(0);
  await page.goto('/projects/list');
  await expect(
    page.getByRole('heading', { name: 'Нет доступа к разделу' }),
  ).toBeVisible();
});
