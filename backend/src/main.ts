import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger as PinoLogger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { AppConfig } from './platform/config/app-config';
import { API_PREFIX } from './platform/http/api-versioning';
import { APP_OPTIONS, configureApp } from './platform/http/configure-app';
import { setupSwagger } from './platform/http/swagger';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    ...APP_OPTIONS,
    bufferLogs: true,
  });
  // Все логи Nest идут через pino: JSON с requestId (§11.10)
  app.useLogger(app.get(PinoLogger));
  const config = app.get(AppConfig);
  const logger = new Logger('Bootstrap');

  configureApp(app, config);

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
