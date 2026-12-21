import { expect, test, type Page } from '@playwright/test';
import {
  PROFILES,
  menu,
  setInitialPassword,
  signIn,
  takePassword,
  title,
  watchConsole,
} from './support';

async function openRoles(page: Page) {
  await page.goto('/settings/roles');
  await expect(
    page.getByRole('heading', { level: 2, name: 'Роли' }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 3, name: 'Все роли' }),
  ).toBeVisible();
}

const editor = (page: Page) =>
  page.getByRole('region', { name: 'Редактор роли' });

async function confirmRole(
  page: Page,
  name: string,
  reason: string,
  preview: string,
) {
  await editor(page).getByRole('button', { name: 'Сохранить' }).click();
  const dialog = page.getByRole('dialog', {
    name: `Сохранить роль «${name}»?`,
  });
  await expect(dialog.getByText(preview, { exact: true })).toBeVisible();
  await dialog.getByLabel('Основание (попадёт в журнал доступов)').fill(reason);
  await dialog.getByRole('button', { name: 'Сохранить' }).click();
  await expect(dialog).toBeHidden();
}

test('настраиваемая роль: создание, изменение, выдача, меню, 403 и журнал', async ({
  page: ops,
  browser,
}) => {
  const stamp = Date.now();
  const draftName = `Клиенты Smoke ${stamp}`;
  const roleName = `Наблюдатель клиентской базы Smoke ${stamp}`;
  const fullName = `Пользователь роли Smoke ${stamp}`;
  const email = `role-reader-${stamp}@qaitadan.local`;
  const createReason = `Приёмка: просмотр клиентской базы ${stamp}`;
  const editReason = `Приёмка: уточнение названия роли ${stamp}`;

  const opsErrors = watchConsole(ops);
  await signIn(ops, PROFILES.ops);
  await openRoles(ops);
  await ops.getByRole('button', { name: 'Новая роль' }).click();
  const newRole = ops.getByRole('dialog', { name: 'Новая роль' });
  await newRole.getByLabel('Название').fill(draftName);
  await newRole.getByRole('button', { name: 'Создать' }).click();

  const roleEditor = editor(ops);
  await expect(
    roleEditor.getByRole('heading', { level: 3, name: 'Права' }),
  ).toBeVisible();
  await roleEditor
    .getByLabel('Для чего роль')
    .fill('Читает клиентскую базу во всех направлениях.');
  await roleEditor
    .getByRole('radio', { name: /^Во всех направлениях/ })
    .check();
  await roleEditor
    .getByRole('button', { name: 'Добавить права: Продажи' })
    .click();
  const grants = ops.getByRole('dialog', { name: 'Права раздела «Продажи»' });
  await grants.getByRole('checkbox', { name: 'Клиенты', exact: true }).check();
  await grants.getByRole('button', { name: 'Готово' }).click();
  await roleEditor.getByRole('button', { name: 'Доступ: Клиенты' }).click();
  await ops.getByRole('option', { name: 'Только чтение', exact: true }).click();
  await roleEditor.getByRole('button', { name: 'Записи: Клиенты' }).click();
  await ops.getByRole('option', { name: 'Все записи', exact: true }).click();
  await confirmRole(
    ops,
    draftName,
    createReason,
    'Клиенты: только чтение, все записи',
  );
  await expect(
    roleEditor.getByRole('button', { name: 'Сохранить' }),
  ).toBeDisabled();

  await roleEditor.getByLabel('Название').fill(roleName);
  await confirmRole(
    ops,
    roleName,
    editReason,
    'Затронет: роль пока никому не назначена.',
  );
  await expect(
    roleEditor.getByRole('button', { name: 'Сохранить' }),
  ).toBeDisabled();

  // Ролями уровня «Обычный» управляет администратор. При создании пользователя
  // нужна хотя бы одна роль, поэтому сначала выдаём Исполнителя.
  const adminContext = await browser.newContext();
  const readerContext = await browser.newContext();
  try {
    const admin = await adminContext.newPage();
    const adminErrors = watchConsole(admin);
    await signIn(admin, PROFILES.admin);
    await admin.goto('/settings/users');
    await admin.getByRole('button', { name: 'Добавить пользователя' }).click();
    const userForm = admin.getByRole('dialog', {
      name: 'Новый пользователь CRM',
    });
    await userForm.getByLabel('ФИО').fill(fullName);
    await userForm.getByLabel('Email').fill(email);
    await userForm.getByRole('checkbox', { name: /^Исполнитель/ }).check();
    await userForm
      .getByRole('group', { name: 'Направления роли «Исполнитель»' })
      .getByRole('checkbox', { name: 'Qaitadan' })
      .check();
    await userForm.getByRole('button', { name: 'Создать' }).click();
    const temporary = await takePassword(admin);

    await openRoles(admin);
    await admin
      .getByRole('region', { name: 'Все роли' })
      .getByRole('button', { name: new RegExp(roleName) })
      .click();
    await editor(admin)
      .getByRole('button', { name: 'Выдать роль человеку' })
      .click();
    const assign = admin.getByRole('dialog', {
      name: `Выдать роль «${roleName}»`,
    });
    await assign.getByRole('button', { name: 'Кому *', exact: true }).click();
    await admin.getByRole('option', { name: new RegExp(fullName) }).click();
    await assign.getByRole('button', { name: 'Выдать', exact: true }).click();
    await expect(assign).toBeHidden();

    await admin.goto('/settings/users');
    // У администратора три действия со строкой — они в меню «⋯»
    await admin
      .getByRole('row', { name: new RegExp(fullName) })
      .getByRole('button', { name: 'Ещё действия' })
      .click();
    await admin.getByRole('menuitem', { name: 'Изменить роли' }).click();
    const edit = admin.getByRole('dialog', { name: `Роли: ${fullName}` });
    await expect(
      edit.getByRole('checkbox', { name: new RegExp(roleName) }),
    ).toBeChecked();
    await edit.getByRole('checkbox', { name: /^Исполнитель/ }).uncheck();
    await edit.getByRole('button', { name: 'Сохранить' }).click();
    await expect(edit).toBeHidden();

    const reader = await readerContext.newPage();
    await setInitialPassword(reader, email, temporary);
    await expect(menu(reader).getByRole('link')).toHaveText([
      'Главная',
      'Клиенты',
    ]);
    await menu(reader)
      .getByRole('link', { name: 'Клиенты', exact: true })
      .click();
    await expect(title(reader)).toHaveText('Клиенты');
    await reader.goto('/projects');
    await expect(title(reader)).toHaveText('Ошибка 403');
    await expect(
      reader.getByRole('heading', { name: 'Нет доступа к разделу' }),
    ).toBeVisible();

    await ops.goto('/settings/access-log');
    const created = ops.getByRole('row').filter({ hasText: createReason });
    await expect(created).toContainText(
      'Появились права: Клиенты: только чтение, все записи',
    );
    const renamed = ops.getByRole('row').filter({ hasText: editReason });
    await expect(renamed).toContainText(
      `Название: «${draftName}» → «${roleName}»`,
    );

    await ops.getByRole('button', { name: 'Пользователь' }).click();
    await ops.getByRole('option', { name: fullName, exact: true }).click();
    const grantEvent = ops
      .getByRole('row', { name: new RegExp(fullName) })
      .getByText(/^Роли: Исполнитель: Qaitadan → /);
    await expect(grantEvent).toContainText(roleName);
    expect(adminErrors()).toEqual([]);
    expect(opsErrors()).toEqual([]);
  } finally {
    await readerContext.close();
    await adminContext.close();
  }
});
