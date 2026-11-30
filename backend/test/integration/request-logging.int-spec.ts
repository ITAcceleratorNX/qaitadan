import { Role } from '@prisma/client';
import { requestUserId } from '../../src/platform/logging/logging.module';
import { accessFor } from '../support/access';

/** platform не зависит от access, поэтому совпадение полей request.user проверяет тест. */
describe('Пользователь в логах запросов', () => {
  it('берётся из AccessContext', () => {
    const user = accessFor([Role.PERFORMER]);

    expect(requestUserId({ user })).toBe('user-1');
  });

  it('отсутствует в запросах без входа', () => {
    expect(requestUserId({})).toBeUndefined();
  });
});
