/** Тот же сервер PostgreSQL, другая база: заменяет имя базы в строке подключения. */
export function withDatabase(connectionUrl: string, database: string): string {
  const url = new URL(connectionUrl);
  url.pathname = `/${database}`;
  if (!url.searchParams.has('schema')) {
    url.searchParams.set('schema', 'public');
  }
  return url.toString();
}

/** Та же база под другой ролью PostgreSQL. */
export function withRole(
  connectionUrl: string,
  role: string,
  password: string,
): string {
  const url = new URL(connectionUrl);
  url.username = role;
  url.password = password;
  return url.toString();
}

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `${name} is not set: run integration tests via "npm run test:e2e"`,
    );
  }
  return value;
}

export const TEMPLATE_DATABASE = 'qaitadan_test_template';
export const TEST_DATABASE_PREFIX = 'qaitadan_test_';
