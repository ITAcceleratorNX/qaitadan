import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, CURRENT_API_VERSION } from './api-versioning';

/**
 * OpenAPI-документ описывает только текущую версию API (/api/v1).
 * Алиасы /api/... без версии в документ не попадают — они устаревшие.
 */
export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Qaitadan CRM API')
    .setDescription('Внутренняя CRM маркетингового агентства Qaitadan.')
    .setVersion(CURRENT_API_VERSION)
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  const versionedPrefix = `/${API_PREFIX}/v${CURRENT_API_VERSION}/`;
  document.paths = Object.fromEntries(
    Object.entries(document.paths).filter(([path]) =>
      path.startsWith(versionedPrefix),
    ),
  );

  SwaggerModule.setup(`${API_PREFIX}/docs`, app, document);
}
