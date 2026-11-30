import type { CookieOptions, Request, Response } from 'express';
import type { AppConfig } from '../../platform/config/app-config';
import {
  API_PREFIX,
  CURRENT_API_VERSION,
} from '../../platform/http/api-versioning';
import type { IssuedSession } from '../sessions/session.service';

const REFRESH_COOKIE = 'qaitadan_refresh';

/**
 * httpOnly — скрипт на странице не прочитает токен; SameSite=Strict — браузер не отправит
 * его с другого сайта; path — cookie уходит только в запросы /auth.
 */
function cookieOptions(config: AppConfig): CookieOptions {
  return {
    httpOnly: true,
    secure: config.secureCookies,
    sameSite: 'strict',
    path: `/${API_PREFIX}/v${CURRENT_API_VERSION}/auth`,
  };
}

export function readRefreshCookie(request: Request): unknown {
  return (request.cookies as Record<string, unknown> | undefined)?.[
    REFRESH_COOKIE
  ];
}

export function setRefreshCookie(
  response: Response,
  session: IssuedSession,
  config: AppConfig,
): void {
  response.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...cookieOptions(config),
    expires: session.expiresAt,
  });
}

export function clearRefreshCookie(
  response: Response,
  config: AppConfig,
): void {
  response.clearCookie(REFRESH_COOKIE, cookieOptions(config));
}
