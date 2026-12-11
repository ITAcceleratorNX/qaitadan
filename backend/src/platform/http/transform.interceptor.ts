import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { ApiSuccessResponse } from './api-response.dto';

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiSuccessResponse<T>
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiSuccessResponse<T>> {
    return next.handle().pipe(
      map((data: unknown) => {
        // Explicit marker instead of guessing by a `success` field (ARCH-6)
        if (data instanceof ApiSuccessResponse) {
          return data as ApiSuccessResponse<T>;
        }
        // Файл (CSV) уходит как есть: конверт JSON к нему не относится
        if (data instanceof StreamableFile) {
          return data as unknown as ApiSuccessResponse<T>;
        }
        return new ApiSuccessResponse(data as T);
      }),
    );
  }
}
