import { screen, within } from '@testing-library/react';
import { useNavigate } from 'react-router-dom';
import {
  page,
  renderWithProviders,
  sessionWith,
  sessionWithGrants,
} from '../test/render';
import { OPERATIONS_DIRECTOR, SALES_HEAD } from '../test/profiles';
import { API, fail, http, ok, server } from '../test/server';
import { App } from './App';

/** Кнопки «Назад» и «Вперёд» браузера */
function History() {
  const navigate = useNavigate();
  return (
    <>
      <button type="button" onClick={() => void navigate(-1)}>
        История: назад
      </button>
      <button type="button" onClick={() => void navigate(1)}>
        История: вперёд
      </button>
    </>
  );
}

const menu = () => within(screen.getByRole('navigation', { name: 'Разделы' }));
const title = () => screen.findByRole('heading', { level: 1 });

beforeEach(() => {
  localStorage.clear();
  // Каркас загружает справочники, если есть references.read
  server.use(
    http.get(`${API}/references/directions`, () => ok(page([]))),
    http.get(`${API}/references/work-units`, () => ok(page([]))),
    http.get(`${API}/references/enums`, () => ok({})),
  );
});

describe('каркас CRM', () => {
  it('открывает Главную с меню всех 11 разделов', async () => {
    renderWithProviders(<App />, {
      session: sessionWithGrants(OPERATIONS_DIRECTOR),
    });

    expect(await title()).toHaveTextContent('Главная');
    expect(menu().getAllByRole('link')).toHaveLength(11);
    expect(menu().getByRole('link', { name: 'Главная' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      screen.getByText('Обзор и управленческие показатели.'),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Раздел в разработке' }),
    ).toBeVisible();
  });

  it('прямая ссылка в закрытый раздел — 403, пункта нет в меню', async () => {
    renderWithProviders(<App />, {
      route: '/projects',
      session: sessionWithGrants(SALES_HEAD),
    });

    expect(await title()).toHaveTextContent('Ошибка 403');
    expect(
      screen.getByRole('heading', { name: 'Нет доступа к разделу' }),
    ).toBeVisible();
    expect(
      menu().queryByRole('link', { name: 'Проекты' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute(
      'href',
      '/',
    );
  });

  it('неизвестный адрес — 404', async () => {
    renderWithProviders(<App />, {
      route: '/directories/services',
      session: sessionWithGrants(OPERATIONS_DIRECTOR),
    });

    expect(await title()).toHaveTextContent('Ошибка 404');
    expect(
      screen.getByRole('heading', { name: 'Страница не найдена' }),
    ).toBeVisible();
  });

  it('раздел открывает первую доступную вкладку, закрытая вкладка — 403', async () => {
    const { user } = renderWithProviders(<App />, {
      route: '/team',
      session: sessionWith(['workload.read']),
    });
    server.use(http.get(`${API}/workload`, () => ok(page([]))));

    expect(await title()).toHaveTextContent('Команда');
    // Страница «Загрузка» загружается по требованию
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent(
      'Загрузка',
    );
    // Одна вкладка: переключать нечего
    expect(
      screen.queryByRole('navigation', { name: 'Вкладки: Команда' }),
    ).not.toBeInTheDocument();

    await user.click(menu().getByRole('link', { name: 'Главная' }));
    expect(await title()).toHaveTextContent('Главная');
  });

  it('переходы по меню и кнопки «Назад» и «Вперёд»', async () => {
    const { user } = renderWithProviders(
      <>
        <App />
        <History />
      </>,
      { session: sessionWithGrants(OPERATIONS_DIRECTOR) },
    );
    server.use(
      http.get(`${API}/events`, () => ok(page([]))),
      http.get(`${API}/tasks`, () => ok(page([]))),
    );
    const heading = (name: string) =>
      screen.findByRole('heading', { level: 1, name });
    await title();

    // Календарь — страница, загружаемая по требованию: ждём её заголовок
    await user.click(menu().getByRole('link', { name: 'Календарь' }));
    expect(await heading('Календарь')).toBeVisible();
    // Задачи тоже загружаются по требованию
    await user.click(menu().getByRole('link', { name: 'Задачи' }));
    expect(await heading('Задачи')).toBeVisible();
    expect(menu().getByRole('link', { name: 'Задачи' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(screen.getByRole('button', { name: 'История: назад' }));
    expect(await heading('Календарь')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'История: вперёд' }));
    expect(await heading('Задачи')).toBeVisible();
  });

  it('меню сворачивается до иконок и запоминает это', async () => {
    const session = sessionWithGrants(OPERATIONS_DIRECTOR);
    const { user, unmount } = renderWithProviders(<App />, { session });
    await title();

    await user.click(screen.getByRole('button', { name: 'Свернуть меню' }));
    // Название пункта остаётся для диктора и всплывает при наведении
    expect(menu().getByRole('link', { name: 'Финансы' })).toHaveAttribute(
      'title',
      'Финансы',
    );
    expect(localStorage.getItem('qaitadan-sidebar')).toBe('collapsed');

    unmount();
    renderWithProviders(<App />, { session });
    expect(
      await screen.findByRole('button', { name: 'Развернуть меню' }),
    ).toBeVisible();
  });

  it('профиль в шапке: роли, закрытие по Escape и выход', async () => {
    let loggedOut = false;
    server.use(
      http.post(`${API}/auth/logout`, () => {
        loggedOut = true;
        return ok(null);
      }),
    );
    const { user } = renderWithProviders(<App />, {
      session: sessionWithGrants(OPERATIONS_DIRECTOR),
    });
    await title();
    const toggle = screen.getByRole('button', {
      name: 'Профиль: Тестовый Пользователь',
    });

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('tester@qaitadan.local')).toBeVisible();
    await user.keyboard('{Escape}');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
    expect(
      screen.queryByRole('button', { name: 'Выйти' }),
    ).not.toBeInTheDocument();

    await user.click(toggle);
    await user.click(screen.getByRole('button', { name: 'Выйти' }));
    // Сессия закончилась: данные и меню прежнего пользователя убраны
    await vi.waitFor(() => {
      expect(
        screen.queryByRole('navigation', { name: 'Разделы' }),
      ).not.toBeInTheDocument();
    });
    expect(loggedOut).toBe(true);
  });

  it('после входа возвращает на страницу из прямой ссылки', async () => {
    server.use(
      http.post(`${API}/auth/login`, () =>
        ok(sessionWith(['client.minimal.read'])),
      ),
    );
    const { user } = renderWithProviders(<App />, { route: '/clients' });

    await user.type(
      await screen.findByLabelText('Email'),
      'tester@qaitadan.local',
    );
    await user.type(screen.getByLabelText('Пароль'), 'test-password');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await title()).toHaveTextContent('Клиенты');
  });

  it('без единого права объясняет, что доступа пока нет', async () => {
    renderWithProviders(<App />, { session: sessionWith([]) });

    expect(await title()).toHaveTextContent('Доступа пока нет');
    expect(menu().queryAllByRole('link')).toHaveLength(0);
  });

  it('право отозвали при открытой сессии: после ответа 403 раздел пропадает без повторного входа', async () => {
    const before = sessionWith(['access_log.read', 'client.minimal.read']);
    const after = sessionWith(['client.minimal.read']).user;
    // Журнал отвечает, когда тест увидел меню со старыми правами
    let answer: (value: undefined) => void = () => undefined;
    const answered = new Promise<undefined>((resolve) => {
      answer = resolve;
    });
    server.use(
      http.get(`${API}/access-log`, async () => {
        await answered;
        return fail(403, 'FORBIDDEN', 'Недостаточно прав');
      }),
      http.get(`${API}/auth/me`, () => ok(after)),
    );
    renderWithProviders(<App />, {
      route: '/settings/access-log',
      session: before,
    });

    await title();
    expect(menu().getByRole('link', { name: 'Настройки' })).toBeVisible();
    answer(undefined);
    // Журнал ответил 403, права перечитаны: раздел закрыт и пропал из меню
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Ошибка 403' }),
    ).toBeVisible();
    expect(
      menu().queryByRole('link', { name: 'Настройки' }),
    ).not.toBeInTheDocument();
    expect(menu().getByRole('link', { name: 'Клиенты' })).toBeVisible();
  });

  it('после выхода следующий вход начинается с Главной', async () => {
    const sessions = [
      sessionWith(['client.minimal.read']),
      sessionWith(['deal.read']),
    ];
    server.use(
      http.post(`${API}/auth/login`, () => ok(sessions.shift() ?? null)),
      http.post(`${API}/auth/logout`, () => ok(null)),
    );
    const { user } = renderWithProviders(<App />, { route: '/clients' });
    const signIn = async () => {
      await user.type(
        await screen.findByLabelText('Email'),
        'a@qaitadan.local',
      );
      await user.type(screen.getByLabelText('Пароль'), 'test-password');
      await user.click(screen.getByRole('button', { name: 'Войти' }));
    };

    await signIn();
    expect(await title()).toHaveTextContent('Клиенты');
    await user.click(screen.getByRole('button', { name: /^Профиль: / }));
    await user.click(screen.getByRole('button', { name: 'Выйти' }));

    await signIn();
    expect(await title()).toHaveTextContent('Главная');
  });
});
