import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ERRORS } from '../../../platform/errors/error-catalog';

/** Описывает настоящий конверт TransformInterceptor, включая страницы и курсоры. */
export function SalesResponse(
  type: Type<unknown>,
  shape: 'one' | 'page' | 'cursor' = 'one',
  status = 200,
) {
  const item = { $ref: getSchemaPath(type) };
  const data =
    shape === 'one'
      ? item
      : {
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
  return applyDecorators(
    ApiExtraModels(type),
    ApiResponse({
      status,
      schema: {
        type: 'object',
        required: ['success', 'data'],
        properties: {
          success: { type: 'boolean', enum: [true] },
          data,
        },
      },
    }),
  );
}
export function SalesErrors() {
  return applyDecorators(
    ...[400, 401, 403, 404, 409, 422].map((status) =>
      ApiResponse({
        status,
        schema: {
          type: 'object',
          properties: {
            success: { type: 'boolean', enum: [false] },
            error: {
              type: 'object',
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
      }),
    ),
  );
}
