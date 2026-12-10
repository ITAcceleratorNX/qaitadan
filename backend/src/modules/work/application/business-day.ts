import type { AccessContext } from '../../../access/policy';
import {
  businessDateToUtc,
  toBusinessDate,
} from '../../../platform/time/business-date';

/**
 * Бизнес-дата запроса (ADR-23): определяется при проверке токена. Без неё — дата часов
 * в поясе агентства, чтобы фоновые сценарии проверяли то же правило.
 */
export function businessDay(access: AccessContext, now: Date): Date {
  return businessDateToUtc(access.businessDate ?? toBusinessDate(now));
}
