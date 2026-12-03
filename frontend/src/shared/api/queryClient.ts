import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './errors';

/** Ошибку 4xx повтор не исправит: повторяются только сбои сети и сервера. */
function shouldRetry(failures: number, error: unknown) {
  if (error instanceof ApiError && error.status < 500) return false;
  return failures < 2;
}

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: shouldRetry,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  });
}
