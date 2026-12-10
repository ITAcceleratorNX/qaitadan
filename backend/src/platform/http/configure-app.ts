import {
  type INestApplication,
  type NestApplicationOptions,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import type { AppConfig } from '../config/app-config';
import { AllExceptionsFilter } from '../errors/all-exceptions.filter';
import { HttpMetrics } from '../monitoring/http-metrics';
import { API_PREFIX, CURRENT_API_VERSION } from './api-versioning';
import { TransformInterceptor } from './transform.interceptor';

/**
 * API принимает только JSON, стандартные парсеры Nest выключены. Разбор urlencoded позволил бы
 * форме с чужого сайта отправить запрос входа: для неё браузер не делает CORS-проверку.
 */
export const APP_OPTIONS = {
  bodyParser: false,
} as const satisfies NestApplicationOptions;

/** В ответах токены, одноразовые пароли и личные данные: их нельзя хранить в кеше. */
function noStore(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/** Адреса /api/v1/…: и у приложения, и в документе OpenAPI (scripts/openapi.ts). */
export function configureRoutes(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: CURRENT_API_VERSION,
  });
}

/**
 * HTTP-конфигурация приложения. Один источник для main.ts и e2e-тестов: тесты проверяют
 * ровно ту настройку, с которой приложение работает в production.
 */
export function configureApp(
  app: NestExpressApplication,
  config: AppConfig,
): void {
  // Первым: время ответа включает всю обработку запроса
  app.use(app.get(HttpMetrics).middleware);
  // За reverse proxy реальный IP клиента берётся из X-Forwarded-For (§12.6)
  app.set('trust proxy', config.env.TRUST_PROXY);
  app.use('/api/v1/private-files', json({ limit: '8mb' }));
  app.useBodyParser('json', { limit: config.env.BODY_LIMIT });
  app.use(cookieParser());
  app.use(noStore);

  // API отдаёт JSON: CSP и COEP для фронта выставляет reverse proxy
  app.use(
    helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }),
  );
  if (config.env.CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: config.env.CORS_ORIGINS, credentials: true });
  }

  configureRoutes(app);

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalInterceptors(new TransformInterceptor());
}
