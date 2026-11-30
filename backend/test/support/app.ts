import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import { AppModule } from '../../src/app.module';
import { AppConfig } from '../../src/platform/config/app-config';
import { PrismaService } from '../../src/platform/database/prisma.service';
import { configureApp } from '../../src/platform/http/configure-app';
import { createTestDatabase } from './database';

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly server: Server;
  readonly prisma: PrismaService;
  close(): Promise<void>;
}

/** Секрет только для тестов: длиннее 32 символов и не из .env.example. */
const TEST_JWT_SECRET = 'e2e-test-secret-not-for-production-0123456789';

/**
 * Полноценное приложение на своей базе: тот же AppModule и та же HTTP-настройка,
 * что в production (configureApp), — тесты проверяют реальное поведение API.
 * controllers — дополнительные контроллеры для проверки глобальных guards.
 */
export async function createTestApp(
  options: { readonly controllers?: Type[] } = {},
): Promise<TestApp> {
  const database = await createTestDatabase();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: database.url,
    JWT_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'silent',
  });

  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  }).compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    logger: false,
  });
  configureApp(app, app.get(AppConfig));
  await app.init();

  return {
    app,
    server: app.getHttpServer(),
    prisma: app.get(PrismaService),
    close: async () => {
      await app.close();
      await database.drop();
    },
  };
}
