import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from '../../app/App';
import type { ChannelResponse, Permission } from '../../shared/api/schema';
import { projectFixture } from '../../test/project';
import { page, renderWithProviders, sessionWith } from '../../test/render';
import { API, fail, http, ok, server } from '../../test/server';

const project = projectFixture();
const chat = (overrides: Partial<ChannelResponse> = {}): ChannelResponse => ({
  id: 'ch-1',
  projectId: project.id,
  dealId: null,
  provider: 'TELEGRAM',
  externalId: null,
  url: 'https://t.me/qaitadan_project',
  version: 1,
  ...overrides,
});

beforeEach(() => {
  localStorage.clear();
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () =>
      ok({ channelProvider: [{ code: 'TELEGRAM', labelRu: 'Telegram' }] }),
    ),
    http.get(`${API}/projects/${project.id}`, () => ok(project)),
  );
});

const open = (permissions: Permission[]) =>
  renderWithProviders(<App />, {
    route: `/projects/list/${project.id}`,
    session: sessionWith(['references.read', 'project.read', ...permissions]),
  });

describe('чат проекта', () => {
  it('без доступа к полной карточке блока чата нет, ошибки «Запись не найдена» тоже', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/communication-channels`, () =>
        fail(404, 'NOT_FOUND', 'Запись не найдена'),
      ),
    );
    open([]);
    expect(
      await screen.findByRole('heading', { name: 'Общие данные' }),
    ).toBeVisible();
    await vi.waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Чат проекта' }),
      ).not.toBeInTheDocument();
    });
    expect(screen.queryByText('Запись не найдена')).not.toBeInTheDocument();
  });

  it('без ссылки — «Чат не подключён», без права кнопки нет', async () => {
    server.use(
      http.get(`${API}/projects/${project.id}/communication-channels`, () =>
        ok(page([])),
      ),
    );
    open([]);
    expect(await screen.findByText('Чат не подключён.')).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Добавить ссылку' }),
    ).not.toBeInTheDocument();
  });

  it('ссылка показывается, правка уходит с версией канала', async () => {
    let body: unknown;
    server.use(
      http.get(`${API}/projects/${project.id}/communication-channels`, () =>
        ok(page([chat()])),
      ),
      http.put(
        `${API}/projects/${project.id}/communication-channels/TELEGRAM`,
        async ({ request }) => {
          body = await request.json();
          return ok(chat({ version: 2 }));
        },
      ),
    );
    const user = userEvent.setup();
    open(['project.write']);
    const link = await screen.findByRole('link', {
      name: 'https://t.me/qaitadan_project',
    });
    expect(link).toHaveAttribute('href', 'https://t.me/qaitadan_project');
    const row = link.closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: 'Изменить' }));
    const dialog = await screen.findByRole('dialog');
    const url = within(dialog).getByLabelText(/Ссылка/);
    await user.clear(url);
    await user.type(url, 'http://insecure');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    expect(
      await within(dialog).findByText('Ссылка вида https://…'),
    ).toBeVisible();
    await user.clear(url);
    await user.type(url, 'https://t.me/new_chat');
    await user.click(within(dialog).getByRole('button', { name: 'Сохранить' }));
    await screen.findByText('Ссылка на чат сохранена');
    expect(body).toEqual({ version: 1, url: 'https://t.me/new_chat' });
  });
});
