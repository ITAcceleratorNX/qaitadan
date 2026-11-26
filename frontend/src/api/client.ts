const TOKEN_KEY = 'qaitadan_token';

export type ApiError = {
  success: false;
  error: { code: string; message: string; details?: unknown };
};

export type ApiSuccess<T> = { success: true; data: T };

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function hasToken() {
  return Boolean(getToken());
}

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);

  const res = await fetch(`/api${path}`, { ...options, headers });
  const json = (await res.json()) as ApiSuccess<T> | ApiError;

  if (!res.ok || !json.success) {
    const message =
      !json.success && 'error' in json
        ? json.error.message
        : `HTTP ${res.status}`;
    if (res.status === 401) {
      setToken(null);
    }
    throw new Error(message);
  }

  return json.data;
}

export function formatMoney(value: string | number) {
  const num = typeof value === 'string' ? Number(value) : value;
  return new Intl.NumberFormat('ru-KZ', {
    style: 'currency',
    currency: 'KZT',
    maximumFractionDigits: 0,
  }).format(num);
}
