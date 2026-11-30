import {
  ValidationPipe,
  VERSION_NEUTRAL,
  VersioningType,
} from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import type { AppConfig } from '../config/app-config';
import { AllExceptionsFilter } from '../errors/all-exceptions.filter';
import {
  API_PREFIX,
  CURRENT_API_VERSION,
  legacyApiDeprecation,
} from './api-versioning';
import { TransformInterceptor } from './transform.interceptor';

/**
 * HTTP-конфигурация приложения. Один источник для main.ts и e2e-тестов: тесты проверяют
 * ровно ту настройку, с которой приложение работает в production.
 */
export function configureApp(
  app: NestExpressApplication,
  config: AppConfig,
): void {
  // За reverse proxy реальный IP клиента берётся из X-Forwarded-For (§12.6)
  app.set('trust proxy', config.env.TRUST_PROXY);
  app.useBodyParser('json', { limit: config.env.BODY_LIMIT });

  // API отдаёт JSON: CSP и COEP для фронта выставляет reverse proxy
  app.use(
    helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }),
  );
  if (config.env.CORS_ORIGINS.length > 0) {
    app.enableCors({ origin: config.env.CORS_ORIGINS, credentials: true });
  }

  app.setGlobalPrefix(API_PREFIX);
  // /api/v1/... — текущая версия; /api/... — устаревший алиас до contract-фазы
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: [CURRENT_API_VERSION, VERSION_NEUTRAL],
  });
  app.use(legacyApiDeprecation);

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
