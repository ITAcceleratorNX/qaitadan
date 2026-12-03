import './openapi-env';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { configureRoutes } from '../src/platform/http/configure-app';
import { createOpenApiDocument } from '../src/platform/http/swagger';

/**
 * Записывает документ OpenAPI в openapi.json: из него фронтенд генерирует типы и клиент
 * (§15.4). База не нужна: в режиме preview Nest не создаёт провайдеров и не подключается
 * к ней. CI проверяет, что файл совпадает с кодом.
 *
 *   npm run openapi -w backend
 */
async function main() {
  const app = await NestFactory.create(AppModule, {
    preview: true,
    logger: ['error'],
  });
  configureRoutes(app);
  const document = createOpenApiDocument(app);
  const target = resolve(__dirname, '../openapi.json');
  writeFileSync(target, `${JSON.stringify(document, null, 2)}\n`);
  await app.close();
}

void main();
