import { Role } from '../support/roles';
import {
  requestPath,
  requestUserId,
} from '../../src/platform/logging/logging.module';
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

describe('Адрес в логах запросов', () => {
  it.each([
    ['/api/v1/employees?q=Нурланова', '/api/v1/employees'],
    ['/api/v1/employees?q=a?b&page=2', '/api/v1/employees'],
    ['/api/v1/employees', '/api/v1/employees'],
    [undefined, undefined],
  ])('%s → %s: параметров в логе нет', (url, logged) => {
    expect(requestPath(url)).toBe(logged);
  });
});
