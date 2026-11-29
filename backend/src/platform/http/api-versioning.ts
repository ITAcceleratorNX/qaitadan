import type { NextFunction, Request, Response } from 'express';

export const API_PREFIX = 'api';
export const CURRENT_API_VERSION = '1';

/** Дата, с которой пути без версии (/api/...) считаются устаревшими (RFC 9745, Unix-время). */
const LEGACY_DEPRECATED_AT = Math.floor(Date.UTC(2026, 11, 1) / 1000);

const VERSIONED_PREFIX = `/${API_PREFIX}/v${CURRENT_API_VERSION}/`;
const LEGACY_PREFIX = `/${API_PREFIX}/`;
const DOCS_PREFIX = `/${API_PREFIX}/docs`;

/**
 * Старые пути /api/... продолжают работать как алиас /api/v1/... до contract-фазы (§11.9),
 * но отвечают заголовками Deprecation и Link на новую версию.
 */
export function legacyApiDeprecation(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const { path } = req;
  const isLegacy =
    path.startsWith(LEGACY_PREFIX) &&
    !path.startsWith(VERSIONED_PREFIX) &&
    !path.startsWith(DOCS_PREFIX);

  if (isLegacy) {
    const successor = `${VERSIONED_PREFIX}${path.slice(LEGACY_PREFIX.length)}`;
    res.setHeader('Deprecation', `@${String(LEGACY_DEPRECATED_AT)}`);
    res.setHeader('Link', `<${successor}>; rel="successor-version"`);
  }
  next();
}
