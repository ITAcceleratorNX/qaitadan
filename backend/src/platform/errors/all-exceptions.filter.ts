import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { ApiErrorResponse } from '../http/api-response.dto';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_ERROR';
    let message = 'Internal server error';
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else {
        const obj = body as Record<string, unknown>;
        message = (obj.message as string) || exception.message;
        details = obj.message;
        if (Array.isArray(obj.message)) {
          message = 'Validation failed';
          details = obj.message;
        }
        const errorName =
          typeof obj.error === 'string'
            ? obj.error.toUpperCase().replace(/\s+/g, '_')
            : '';
        code = errorName || HttpStatus[status] || 'HTTP_ERROR';
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      this.logger.error(exception.message, exception.stack);
    } else {
      this.logger.error('Unknown exception', String(exception));
    }

    if (status >= 500 && !(exception instanceof Error)) {
      this.logger.error(JSON.stringify(exception));
    }

    response.status(status).json(new ApiErrorResponse(code, message, details));
  }
}
