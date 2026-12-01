import { api } from './client';
import { toQuery } from './page';

type LogPerson = { id: string; fullName: string | null };

type Change = { from: unknown; to: unknown };

export type AccessEvent = {
  id: string;
  occurredAt: string;
  action: string;
  /** Чья учётная запись */
  user: LogPerson;
  /** Кто это сделал; null — система или команда на сервере */
  actor: LogPerson | null;
  changes: Record<string, Change> | null;
  reason: string | null;
  ip: string | null;
};

/** Новые события сверху; after — nextAfter из прошлого ответа. */
export function listAccessEvents(params: { userId?: string; after?: string }) {
  return api<{
    items: AccessEvent[];
    meta: { limit: number; nextAfter: string | null };
  }>(`/access-log${toQuery(params)}`);
}
