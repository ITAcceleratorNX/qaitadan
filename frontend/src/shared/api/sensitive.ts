import type { Query } from '@tanstack/react-query';

/**
 * Защищённые данные — суммы оплаты, базовые ставки, финансовый профиль (ТЗ №3
 * §7.2): в кэше они живут, только пока открыт экран, который их показал.
 * После ухода с него запрос сразу удаляется, а при смене прав или пользователя
 * удаляется весь кэш. Опции добавляются к useQuery / usePagedQuery.
 */
export const SENSITIVE = { gcTime: 0, meta: { sensitive: true } } as const;

export const isSensitive = (query: Query) => query.meta?.sensitive === true;
