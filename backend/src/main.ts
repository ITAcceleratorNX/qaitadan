import {
  Logger,
  ValidationPipe,
  VERSION_NEUTRAL,
  VersioningType,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AppConfig } from './platform/config/app-config';
import { AllExceptionsFilter } from './platform/errors/all-exceptions.filter';
import { TransformInterceptor } from './platform/http/transform.interceptor';
import {
  API_PREFIX,
  CURRENT_API_VERSION,
  legacyApiDeprecation,
} from './platform/http/api-versioning';
import { setupSwagger } from './platform/http/swagger';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });
  // Все логи Nest идут через pino: JSON с requestId (§11.10)
  app.useLogger(app.get(PinoLogger));
  const config = app.get(AppConfig);
  const logger = new Logger('Bootstrap');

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

  // SIGTERM при деплое: перестать принимать запросы, завершить текущие, закрыть пул БД
  app.enableShutdownHooks();

  if (config.swaggerEnabled) {
    setupSwagger(app);
  }

  await app.listen(config.env.PORT);
  logger.log(`Qaitadan CRM backend listening on port ${config.env.PORT}`);
  if (config.swaggerEnabled) {
    logger.log(`OpenAPI docs: /${API_PREFIX}/docs`);
  }
}

void bootstrap();
