import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Text } from '../http/text.decorator';

/** Поле DTO с ключом повтора: предел длины — как у idempotent_requests.idempotency_key. */
export const IdempotencyKey = (): PropertyDecorator =>
  applyDecorators(
    ApiProperty({
      description:
        'Ключ повтора: тот же ключ и то же тело вернут прежний результат, другое тело — 409 IDEMPOTENCY_KEY_REUSED',
      maxLength: 100,
    }),
    Text(100),
  );
