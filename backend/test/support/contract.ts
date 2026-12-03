import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Ajv, type ValidateFunction } from 'ajv';
import addFormatsModule from 'ajv-formats';
import type { NextFunction, Request, Response } from 'express';
import { routeTemplate } from '../../src/platform/http/route-template';
import { createOpenApiDocument } from '../../src/platform/http/swagger';

// ajv-formats — модуль CommonJS: под ESM default приходит объектом модуля
const addFormats = ((addFormatsModule as { default?: unknown }).default ??
  addFormatsModule) as typeof addFormatsModule;

const SCHEMAS = 'openapi';

/**
 * Схема OpenAPI 3.0 → JSON Schema для Ajv. Объект со свойствами строгий: поле, которого нет
 * в документе, — ошибка. Иначе фронтенд получил бы поле, которого нет в его типах.
 */
function toJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toJsonSchema);
  if (node === null || typeof node !== 'object') return node;

  const schema: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node)) {
    schema[key] =
      key === '$ref' && typeof value === 'string'
        ? value.replace(
            '#/components/schemas/',
            `${SCHEMAS}#/components/schemas/`,
          )
        : toJsonSchema(value);
  }
  if (schema.properties && schema.additionalProperties === undefined) {
    schema.additionalProperties = false;
  }
  if (schema.nullable !== true) return schema;

  // Nest описывает nullable-ссылку как { nullable, type: object, allOf: [$ref] }:
  // null проверяется отдельной веткой, иначе его отвергнет allOf
  delete schema.nullable;
  return { anyOf: [schema, { type: 'null' }] };
}

/** Express: /api/v1/users/:id; OpenAPI: /api/v1/users/{id}. */
const toOpenApiPath = (path: string) => path.replace(/:(\w+)/g, '{$1}');

/**
 * Сверяет каждый успешный ответ JSON с документом OpenAPI (§11.9, ARCH-9): из документа
 * фронтенд генерирует свои типы. Ответ без описания или с другими полями превращается
 * в 500 CONTRACT_VIOLATION, а подробности печатаются: тест, который ждёт 2xx, упадёт.
 */
export function contractCheck(app: INestApplication) {
  let validators: Map<string, ValidateFunction | null> | undefined;
  let document: OpenAPIObject | undefined;
  const ajv = new Ajv({ strict: false, allErrors: true, logger: false });
  addFormats(ajv);

  const validatorFor = (
    key: string,
    method: string,
    path: string,
    status: number,
  ) => {
    document ??= createOpenApiDocument(app);
    if (!validators) {
      validators = new Map();
      ajv.addSchema(
        toJsonSchema({ components: document.components }) as object,
        SCHEMAS,
      );
    }
    if (!validators.has(key)) {
      const operation = document.paths[path]?.[method as 'get'] as
        | {
            responses?: Record<
              string,
              { content?: Record<string, { schema?: unknown }> }
            >;
          }
        | undefined;
      const schema =
        operation?.responses?.[String(status)]?.content?.['application/json']
          ?.schema;
      validators.set(
        key,
        schema ? ajv.compile(toJsonSchema(schema) as object) : null,
      );
    }
    return validators.get(key);
  };

  return (req: Request, res: Response, next: NextFunction) => {
    const json = res.json.bind(res);
    res.json = (body: unknown) => {
      const template = routeTemplate(req);
      const status = res.statusCode;
      // 204 уходит без тела: проверять нечего, описан ли он — проверяет тест документа
      if (!template || status < 200 || status >= 300 || status === 204) {
        return json(body);
      }

      const method = req.method.toLowerCase();
      const path = toOpenApiPath(template);
      const key = `${method} ${path} ${status}`;
      const validate = validatorFor(key, method, path, status);
      // Проверяется то, что получит клиент: даты — строками, без полей undefined
      const sent: unknown =
        body === undefined ? undefined : JSON.parse(JSON.stringify(body));
      const problem =
        validate === null
          ? `${key}: response is not described in OpenAPI`
          : validate && !validate(sent)
            ? `${key}: ${ajv.errorsText(validate.errors, { separator: '; ' })}`
            : undefined;
      if (!problem) return json(body);

      process.stderr.write(`CONTRACT_VIOLATION ${problem}\n`);
      res.status(500);
      return json({
        success: false,
        error: { code: 'CONTRACT_VIOLATION', message: problem },
      });
    };
    next();
  };
}
