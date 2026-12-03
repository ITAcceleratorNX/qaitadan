import type { Event } from '@sentry/node';
import { firstLine, scrubEvent } from './error-reporter';

describe('Что уходит в Sentry', () => {
  it.each([
    ['Сбой\nаргументы: оклад 777000', 'Сбой'],
    [
      '\n\nInvalid `prisma.employee.update()` invocation:\n{ salary: 1 }',
      'Invalid `prisma.employee.update()` invocation:',
    ],
    ['  отступ  ', 'отступ'],
    ['', ''],
  ])('сообщение %j → %j', (message, sent) => {
    expect(firstLine(message)).toBe(sent);
  });

  it('длинная строка обрезается', () => {
    expect(firstLine('я'.repeat(1000))).toHaveLength(300);
  });

  it('убирает запрос, крошки, extra и всё о пользователе, кроме id', () => {
    const event: Event = {
      message: 'Первая\nвторая',
      request: {
        url: 'https://crm.test.kz/api/v1/employees?q=Нурланова',
        headers: { cookie: 'refresh=1' },
        data: { salary: '1' },
      },
      breadcrumbs: [{ message: 'console' }],
      extra: { body: '{}' },
      user: { id: 'user-1', email: 'a@b.kz', ip_address: '10.0.0.1' },
      exception: {
        values: [
          { type: 'Error', value: 'Причина\nзначения' },
          { type: 'Error', value: 'Следствие\nзначения' },
        ],
      },
    };

    expect(scrubEvent(event)).toEqual({
      message: 'Первая',
      user: { id: 'user-1' },
      exception: {
        values: [
          { type: 'Error', value: 'Причина' },
          { type: 'Error', value: 'Следствие' },
        ],
      },
    });
  });

  it('событие без пользователя остаётся без него', () => {
    expect(scrubEvent({ user: { email: 'a@b.kz' } }).user).toBeUndefined();
  });
});
