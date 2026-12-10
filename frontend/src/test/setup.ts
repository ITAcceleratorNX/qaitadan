import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { setAccessToken } from '../shared/api/session';
import { server } from './server';

// Страницы загружаются лениво: при полном параллельном прогоне первый рендер
// страницы по адресу бывает дольше секунды по умолчанию.
configure({ asyncUtilTimeout: 3000 });

// В jsdom у <dialog> нет showModal и close: окну в тестах хватает атрибута open
const dialog: object = HTMLDialogElement.prototype;
if (!('showModal' in dialog)) {
  Object.assign(dialog, {
    showModal(this: HTMLDialogElement) {
      this.open = true;
    },
    close(this: HTMLDialogElement) {
      this.open = false;
    },
  });
}

// Запрос, для которого тест не описал ответ, — ошибка теста, а не поход в сеть
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  setAccessToken(null);
});
afterAll(() => {
  server.close();
});
