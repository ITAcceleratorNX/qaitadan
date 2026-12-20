import { screen, within } from '@testing-library/react';
import type { RoleResponse } from '../../shared/api/schema';
import {
  ADMIN,
  CEO,
  MANAGER,
  NO_CHANGES,
  REASON,
  renderRolesPage,
  serveRoles,
} from '../../test/roles';
import { API, http, ok, server } from '../../test/server';

const REQUISITES = {
  resource: 'requisites',
  level: 'READ',
  scope: 'RESPONSIBLE',
} as const;

describe('RolesPage', () => {
  it('добавленное право: «Что изменится», основание и сохранение с версией', async () => {
    const { roles, sent } = serveRoles([ADMIN, MANAGER]);
    server.use(
      http.post(`${API}/roles/:id/preview`, async ({ request }) => {
        sent.preview = await request.json();
        return ok({
          ...NO_CHANGES,
          level: { from: 'STANDARD', to: 'MANAGEMENT' },
          grants: { added: [REQUISITES], changed: [], removed: [] },
        });
      }),
      http.patch(`${API}/roles/:id`, async ({ request }) => {
        sent.patch = await request.json();
        const saved: RoleResponse = {
          ...MANAGER,
          version: 4,
          level: 'MANAGEMENT',
          grants: [...MANAGER.grants, REQUISITES],
        };
        roles.set(saved.id, saved);
        return ok(saved);
      }),
    );
    const { user } = renderRolesPage(CEO);

    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    expect(await within(editor).findByLabelText(/Название/)).toHaveValue(
      'Аккаунт-менеджер',
    );
    const list = screen.getByRole('region', { name: 'Все роли' });
    expect(
      within(list).getByRole('button', { name: /Аккаунт-менеджер/ }),
    ).toHaveAttribute('aria-current', 'true');

    await user.click(
      within(editor).getByRole('button', { name: 'Добавить права: Продажи' }),
    );
    const picker = screen.getByRole('dialog', {
      name: 'Права раздела «Продажи»',
    });
    await user.click(
      within(picker).getByRole('checkbox', { name: 'Реквизиты клиентов' }),
    );
    await user.click(within(picker).getByRole('button', { name: 'Готово' }));

    expect(
      within(editor).getByText(
        'Не сохранено: добавлено 1, изменено 0, убрано 0',
      ),
    ).toBeInTheDocument();
    expect(
      within(editor).getByText('Уровень повысится: «Обычный» → «Руководство».'),
    ).toBeInTheDocument();

    await user.click(within(editor).getByRole('button', { name: 'Сохранить' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Сохранить роль «Аккаунт-менеджер»?',
    });
    expect(
      await within(dialog).findByText(
        'Реквизиты клиентов: только чтение, где ответственный',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('«Обычный» → «Руководство»'),
    ).toBeInTheDocument();
    expect(sent.preview).toEqual({
      name: 'Аккаунт-менеджер',
      description: 'Ведёт клиентов',
      directionMode: 'ALL',
      directionIds: null,
      grants: [...MANAGER.grants, REQUISITES],
    });

    await user.type(within(dialog).getByLabelText(/Основание/), REASON);
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));

    expect(
      await screen.findByText(
        'Роль «Аккаунт-менеджер» сохранена. Изменение и основание записаны в журнал доступов.',
      ),
    ).toBeInTheDocument();
    expect(sent.patch).toEqual({
      ...(sent.preview as object),
      version: 3,
      reason: REASON,
    });
    expect(await screen.findByText('Изменений нет')).toBeInTheDocument();
  });

  it('один вариант — текстом, а не серым полем; у «Руководства» есть пояснение', async () => {
    serveRoles([
      ADMIN,
      {
        ...MANAGER,
        grants: [...MANAGER.grants, REQUISITES],
      },
    ]);
    renderRolesPage(CEO);
    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    // У клиентов два уровня — выбор есть
    expect(
      await within(editor).findByRole('button', {
        name: /Доступ: Клиенты/,
      }),
    ).toBeEnabled();
    // У реквизитов уровень один — просто текст
    const level = within(editor).getByLabelText('Доступ: Реквизиты клиентов');
    expect(level.tagName).toBe('SPAN');
    expect(level).toHaveTextContent('Только чтение');
    expect(
      within(editor).getByTitle(/управляет только руководство/),
    ).toHaveTextContent('Руководство');
  });

  it('системная роль — только просмотр: права из её разрешений', async () => {
    serveRoles([ADMIN, MANAGER]);
    renderRolesPage(CEO, `/settings/roles?role=${ADMIN.id}`);

    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    expect(
      await within(editor).findByText(/Системная роль\./),
    ).toBeInTheDocument();
    expect(within(editor).getByLabelText(/Название/)).toBeDisabled();
    expect(within(editor).getByText('Клиенты')).toBeInTheDocument();
    expect(within(editor).getByText('Сервер')).toBeInTheDocument();
    expect(
      within(editor).queryByRole('button', { name: 'Сохранить' }),
    ).not.toBeInTheDocument();
    expect(
      within(editor).queryByRole('button', { name: /Добавить права/ }),
    ).not.toBeInTheDocument();
  });

  it('без roles.manage роли только видно: нет создания и сохранения', async () => {
    serveRoles([ADMIN, MANAGER]);
    renderRolesPage(['roles.read']);

    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    expect(
      await within(editor).findByText(
        /Роли меняют CEO и операционный директор/,
      ),
    ).toBeInTheDocument();
    expect(within(editor).getByLabelText(/Название/)).toBeDisabled();
    expect(
      screen.queryByRole('button', { name: 'Новая роль' }),
    ).not.toBeInTheDocument();
    expect(
      within(editor).queryByRole('button', { name: 'Сохранить' }),
    ).not.toBeInTheDocument();
  });

  it('несохранённые изменения: при переходе к другой роли спрашивает', async () => {
    serveRoles([ADMIN, MANAGER]);
    const { user } = renderRolesPage(CEO);

    const editor = await screen.findByRole('region', { name: 'Редактор роли' });
    const name = await within(editor).findByLabelText(/Название/);
    await user.type(name, ' 2');
    await user.click(
      within(screen.getByRole('region', { name: 'Все роли' })).getByRole(
        'button',
        {
          name: /Администратор/,
        },
      ),
    );

    const confirm = await screen.findByRole('dialog', {
      name: 'Уйти без сохранения?',
    });
    await user.click(within(confirm).getByRole('button', { name: 'Отмена' }));
    expect(name).toHaveValue('Аккаунт-менеджер 2');
  });
});
