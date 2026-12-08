import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiExtraModels,
  ApiResponse,
  getSchemaPath,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { ERRORS } from '../errors/error-catalog';

type SchemaObject = NonNullable<
  NonNullable<OpenAPIObject['components']>['schemas']
>[string];

/**
 * Форма data в ответе: одна запись, массив, страница (items + meta) или курсор
 * (items + nextCursor).
 */
type Shape = 'one' | 'list' | 'page' | 'cursor';

function dataSchema(
  type: Type<unknown>,
  shape: Shape,
  nullableOne = false,
): SchemaObject {
  const item = { $ref: getSchemaPath(type) };
  if (shape === 'one')
    return nullableOne
      ? { anyOf: [item, { type: 'object', nullable: true, enum: [null] }] }
      : item;
  if (shape === 'list') return { type: 'array', items: item };
  return {
    type: 'object',
    required: ['items', shape === 'page' ? 'meta' : 'nextCursor'],
    properties: {
      items: { type: 'array', items: item },
      ...(shape === 'page'
        ? {
            meta: {
              type: 'object',
              required: ['page', 'limit', 'total'],
              properties: {
                page: { type: 'integer' },
                limit: { type: 'integer' },
                total: { type: 'integer' },
              },
            },
          }
        : { nextCursor: { type: 'string', nullable: true } }),
    },
  };
}

/** Описывает настоящий конверт TransformInterceptor: { success: true, data }. */
export function ApiDataResponse(
  type: Type<unknown>,
  shape: Shape = 'one',
  status = 200,
  nullableOne = false,
) {
  return applyDecorators(
    ApiExtraModels(type),
    ApiResponse({
      status,
      schema: {
        type: 'object',
        required: ['success', 'data'],
        properties: {
          success: { type: 'boolean', enum: [true] },
          data: dataSchema(type, shape, nullableOne),
        },
      },
    }),
  );
}

/** Успешный ответ без тела. */
export function ApiEmptyResponse() {
  return ApiResponse({ status: 204, description: 'Без тела ответа' });
}

const ERROR_STATUSES = [400, 401, 403, 404, 409, 422, 429] as const;

const errorSchemaName = (status: number) => `ApiError${status}`;

/**
 * Схемы ошибок по статусам. Одни на все маршруты: в документе они описаны один раз,
 * а маршруты ссылаются на них (createOpenApiDocument добавляет их в components).
 */
export const ERROR_SCHEMAS: Record<string, SchemaObject> = Object.fromEntries(
  ERROR_STATUSES.map((status) => [
    errorSchemaName(status),
    {
      type: 'object',
      required: ['success', 'error'],
      properties: {
        success: { type: 'boolean', enum: [false] },
        error: {
          type: 'object',
          required: ['code', 'message'],
          properties: {
            code: {
              type: 'string',
              enum: Object.entries(ERRORS)
                .filter(([, error]) => error.status === status)
                .map(([code]) => code),
            },
            message: { type: 'string' },
            requestId: { type: 'string' },
            details: {},
          },
        },
      },
    },
  ]),
);

export function ApiErrors() {
  return applyDecorators(
    ...ERROR_STATUSES.map((status) =>
      ApiResponse({
        status,
        schema: { $ref: getSchemaPath(errorSchemaName(status)) },
      }),
    ),
  );
}
