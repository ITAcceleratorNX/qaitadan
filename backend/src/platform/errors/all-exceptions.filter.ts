import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { ApiErrorResponse } from '../http/api-response.dto';
import { getRequestId } from '../http/request-id';
import { routeTemplate } from '../http/route-template';
import { requestUserId } from '../logging/logging.module';
import type { ErrorReporter } from '../monitoring/error-reporter';
import { toApiError } from './to-api-error';

/** Клиент узнаёт, когда повторить запрос, и из заголовка, и из details. */
function retryAfterSeconds(details: unknown): number | undefined {
  if (typeof details !== 'object' || details === null) return undefined;
  const { retryAfterSeconds: seconds } = details as Record<string, unknown>;
  return typeof seconds === 'number' ? seconds : undefined;
}

/**
 * Единая точка ответа об ошибке (§11.3). Клиент получает код из каталога, понятное сообщение
 * и requestId; подробности (стек, текст ошибки БД) пишутся только в лог. Ошибки сервера (5xx)
 * уходят и в Sentry (§13.3) с тем же requestId.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  constructor(private readonly reporter: ErrorReporter) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    const error = toApiError(exception);
    const requestId = getRequestId(request);

    if (error.status >= 500) {
      this.logger.error(
        exception instanceof Error
          ? (exception.stack ?? exception.message)
          : String(exception),
      );
      this.reporter.report(exception, {
        requestId,
        userId: requestUserId(request),
        route: routeTemplate(request),
        method: request.method,
      });
    }

    if (response.headersSent) return;
    const retryAfter = retryAfterSeconds(error.details);
    if (retryAfter !== undefined) {
      response.setHeader('Retry-After', String(retryAfter));
    }
    response
      .status(error.status)
      .json(
        new ApiErrorResponse(
          error.code,
          error.message,
          error.details,
          requestId,
        ),
      );
  }
}
