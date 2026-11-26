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
  };

  constructor(code: string, message: string, details?: unknown) {
    this.success = false;
    this.error = { code, message, details };
  }
}
