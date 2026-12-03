import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createOpenApiDocument } from '../../src/platform/http/swagger';
import { type TestApp, createTestApp } from '../support/app';

type Operation = { responses?: Record<string, { content?: unknown }> };

/** Успешный ответ описан, если у него есть схема тела или это 204 без тела. */
const isDocumented = ({ responses = {} }: Operation) =>
  Object.entries(responses).some(
    ([status, response]) =>
      status === '204' ||
      (status.startsWith('2') && response.content !== undefined),
  );

/**
 * Документ OpenAPI — договор с фронтендом (§11.9, §15.4): из openapi.json генерируются его
 * типы и клиент, а каждый успешный ответ e2e-тестов сверяется с документом
 * (test/support/contract.ts).
 */
describe('Документ OpenAPI (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('описывает успешный ответ каждой операции', () => {
    const { paths } = createOpenApiDocument(t.app);
    const undocumented = Object.entries(paths).flatMap(([path, item]) =>
      Object.entries(item as Record<string, Operation>)
        .filter(([, operation]) => !isDocumented(operation))
        .map(([method]) => `${method.toUpperCase()} ${path}`),
    );

    expect(undocumented).toEqual([]);
  });

  it('openapi.json совпадает с кодом (обновить: npm run openapi -w backend)', () => {
    const saved: unknown = JSON.parse(
      readFileSync(resolve(__dirname, '../../openapi.json'), 'utf8'),
    );
    const current: unknown = JSON.parse(
      JSON.stringify(createOpenApiDocument(t.app)),
    );

    expect(saved).toEqual(current);
  });
});
