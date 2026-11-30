import { Role } from '@prisma/client';
import { AccessContext } from '../../src/access/policy';
import { requestUserId } from '../../src/platform/logging/logging.module';

/** platform не зависит от access, поэтому совпадение полей request.user проверяет тест. */
describe('Пользователь в логах запросов', () => {
  it('берётся из AccessContext', () => {
    const user = new AccessContext('user-1', [Role.PERFORMER], 'employee-1');

    expect(requestUserId({ user })).toBe('user-1');
  });

  it('отсутствует в запросах без входа', () => {
    expect(requestUserId({})).toBeUndefined();
  });
});
