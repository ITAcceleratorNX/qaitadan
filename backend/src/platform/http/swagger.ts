import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { API_PREFIX, CURRENT_API_VERSION } from './api-versioning';

/** OpenAPI-документ текущей версии API (/api/v1). */
export function setupSwagger(app: INestApplication): void {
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
  SwaggerModule.setup(`${API_PREFIX}/docs`, app, document);
}
