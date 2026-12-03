import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  SwaggerModule,
} from '@nestjs/swagger';
import { ERROR_SCHEMAS } from './api-data-response.decorator';
import { API_PREFIX, CURRENT_API_VERSION } from './api-versioning';

/** OpenAPI-документ текущей версии API (/api/v1). */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Qaitadan CRM API')
    .setDescription('Внутренняя CRM маркетингового агентства Qaitadan.')
    .setVersion(CURRENT_API_VERSION)
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config, {
    // Стабильные operationId (Controller_method): по ним генерируется типизированный
    // клиент фронтенда (§15.4)
    operationIdFactory: (controllerKey, methodKey) =>
      `${controllerKey}_${methodKey}`,
  });
  // Ошибки одинаковы для всех маршрутов, ApiErrors() ссылается на эти схемы
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...ERROR_SCHEMAS },
  };
  return document;
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, createOpenApiDocument(app));
}
