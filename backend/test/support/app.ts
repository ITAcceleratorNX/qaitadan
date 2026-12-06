import type { Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Server } from 'node:http';
import { AppModule } from '../../src/app.module';
import { AppConfig } from '../../src/platform/config/app-config';
import { Clock } from '../../src/platform/time/clock';
import { PrismaService } from '../../src/platform/database/prisma.service';
import {
  APP_OPTIONS,
  configureApp,
} from '../../src/platform/http/configure-app';
import { contractCheck } from './contract';
import { createTestDatabase } from './database';
import { ROLES, type Role } from './roles';

export interface TestApp {
  readonly app: NestExpressApplication;
  readonly server: Server;
  readonly prisma: PrismaService;
  /** id направлений, которые создаёт миграция. */
  readonly directions: { readonly QAITADAN: string; readonly ADWAVE: string };
  /** id системных ролей и ролей по умолчанию: API выдаёт роли по id. */
  readonly roles: Readonly<Record<Role, string>>;
  close(): Promise<void>;
}

/** Секрет только для тестов: длиннее 32 символов и не из .env.example. */
const TEST_JWT_SECRET = 'e2e-test-secret-not-for-production-0123456789';

/**
 * Полноценное приложение на своей базе: тот же AppModule, та же HTTP-настройка
 * (configureApp) и те же права в базе, что в production (роль app_runtime).
 * controllers — дополнительные контроллеры для проверки глобальных guards;
 * clock — управляемые часы; env — переменные окружения для этого приложения.
 *
 * В одном процессе одновременно может работать только одно приложение: nestjs-cls хранит
 * часть состояния глобально и сбрасывает её при закрытии любого из них.
 */
export async function createTestApp(
  options: {
    readonly controllers?: Type[];
    readonly clock?: Clock;
    readonly env?: Readonly<Record<string, string>>;
  } = {},
): Promise<TestApp> {
  const database = await createTestDatabase();
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: database.urlFor('app_runtime'),
    JWT_SECRET: TEST_JWT_SECRET,
    LOG_LEVEL: 'silent',
    // Любой свободный порт: тесты идут в нескольких процессах сразу
    METRICS_PORT: '0',
    ...options.env,
  });

  const builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.controllers ?? [],
  });
  if (options.clock) {
    builder.overrideProvider(Clock).useValue(options.clock);
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({
    ...APP_OPTIONS,
    logger: false,
  });
  configureApp(app, app.get(AppConfig));
  // Каждый успешный ответ сверяется с документом OpenAPI, по которому работает фронтенд
  app.use(contractCheck(app));
  await app.init();

  const prisma = app.get(PrismaService);
  const directionId = async (code: string) =>
    (await prisma.direction.findUniqueOrThrow({ where: { code } })).id;

  const roleRows = await prisma.role.findMany({
    where: { code: { in: [...ROLES] } },
    select: { id: true, code: true },
  });
  const roles = Object.fromEntries(
    roleRows.map(({ id, code }) => [code, id]),
  ) as Record<Role, string>;

  return {
    app,
    server: app.getHttpServer(),
    prisma,
    roles,
    directions: {
      QAITADAN: await directionId('QAITADAN'),
      ADWAVE: await directionId('ADWAVE'),
    },
    close: async () => {
      await app.close();
      await database.drop();
    },
  };
}
