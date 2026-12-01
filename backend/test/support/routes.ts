import { type INestApplication, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import {
  type AccessRule,
  accessRuleOf,
} from '../../src/platform/http/access-rule';

export interface Route {
  readonly method: string;
  /** Путь без префикса и версии: /users/:id/roles. */
  readonly path: string;
  readonly rule: AccessRule | undefined;
}

function pathOf(target: object): string {
  const path = Reflect.getMetadata(PATH_METADATA, target) as string;
  return path.replace(/^\/|\/$/g, '');
}

function methodOf(handler: object): string {
  return RequestMethod[
    Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod
  ];
}

/** Все маршруты всех контроллеров приложения с их правилами доступа. */
export function listRoutes(app: INestApplication): Route[] {
  const scanner = new MetadataScanner();
  const routes: Route[] = [];

  for (const module of app.get(ModulesContainer).values()) {
    for (const { metatype } of module.controllers.values()) {
      if (!metatype) continue;
      const prototype = metatype.prototype as Record<string, object>;
      for (const name of scanner.getAllMethodNames(prototype)) {
        const handler = prototype[name];
        if (!handler || !Reflect.hasMetadata(PATH_METADATA, handler)) continue;
        const parts = [pathOf(metatype), pathOf(handler)];
        routes.push({
          method: methodOf(handler),
          path: `/${parts.filter(Boolean).join('/')}`,
          rule: accessRuleOf(handler),
        });
      }
    }
  }
  return routes;
}

export function describeRule(rule: AccessRule | undefined): string {
  if (!rule) return 'NO RULE';
  return rule.kind === 'permission' ? rule.permission : rule.kind;
}
