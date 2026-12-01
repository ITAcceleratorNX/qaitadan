export class ApiSuccessResponse<T> {
  success: true;
  data: T;
  meta?: Record<string, unknown>;

  constructor(data: T, meta?: Record<string, unknown>) {
    this.success = true;
    this.data = data;
    if (meta) this.meta = meta;
  }
}

export class ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
    /** По requestId ошибку находят в логах и Sentry (§11.10). */
    requestId?: string;
  };

  constructor(
    code: string,
    message: string,
    details?: unknown,
    requestId?: string,
  ) {
    this.success = false;
    this.error = { code, message, details, requestId };
  }
}
