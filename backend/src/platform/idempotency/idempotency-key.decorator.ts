import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { Omittable } from '../http/omittable.decorator';
import { Text } from '../http/text.decorator';

/**
 * Поле DTO с ключом повтора: предел длины — как у idempotent_requests.idempotency_key.
 * `optional` — для методов, которые появились раньше ключа: без него запрос обычный.
 */
export const IdempotencyKey = ({ optional = false } = {}): PropertyDecorator =>
  applyDecorators(
    ApiProperty({
      description:
        'Ключ повтора: тот же ключ и то же тело вернут прежний результат, другое тело — 409 IDEMPOTENCY_KEY_REUSED',
      maxLength: 100,
      required: !optional,
    }),
    ...(optional ? [Omittable()] : []),
    Text(100),
  );
