import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DomainError } from './domain-error';
import { ERRORS } from './error-catalog';
import { toApiError } from './to-api-error';

const clientVersion = '6.19.3';

/** Текст ошибки в том виде, в каком его отдаёт Prisma 6.19 для нарушений в PostgreSQL. */
function postgresError(code: string, message: string, hint?: string) {
  const hintPart = hint ? `Some("${hint}")` : 'None';
  return new Prisma.PrismaClientUnknownRequestError(
    `Error occurred during query execution:\nConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "${code}", message: "${message}", severity: "ERROR", detail: Some("Failing row contains (secret@example.com, +77001234567)."), column: None, hint: ${hintPart} }), transient: false })`,
    { clientVersion },
  );
}

describe('toApiError', () => {
  it('отдаёт статус и текст доменной ошибки из каталога', () => {
    const result = toApiError(
      new DomainError('CONCURRENT_MODIFICATION', { id: '42' }),
    );

    expect(result).toEqual({
      status: 409,
      code: 'CONCURRENT_MODIFICATION',
      message: ERRORS.CONCURRENT_MODIFICATION.message,
      details: { id: '42' },
    });
  });

  it('сохраняет код и сообщение HttpException', () => {
    expect(toApiError(new NotFoundException('Package not found'))).toEqual({
      status: 404,
      code: 'NOT_FOUND',
      message: 'Package not found',
    });
    expect(toApiError(new UnauthorizedException()).code).toBe('UNAUTHORIZED');
  });

  it('превращает ошибки ValidationPipe в VALIDATION_FAILED со списком нарушений', () => {
    const result = toApiError(
      new BadRequestException(['email must be an email']),
    );

    expect(result).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      details: ['email must be an email'],
    });
  });

  it.each([
    ['P2002', 409, 'UNIQUE_VIOLATION'],
    ['P2003', 409, 'REFERENCE_VIOLATION'],
    ['P2025', 404, 'NOT_FOUND'],
    ['P2000', 400, 'VALIDATION_FAILED'],
    ['P1001', 500, 'INTERNAL_ERROR'],
  ])(
    'переводит известную ошибку Prisma %s в %i %s',
    (code, status, apiCode) => {
      const error = new Prisma.PrismaClientKnownRequestError('db failure', {
        code,
        clientVersion,
        meta: { target: ['email'] },
      });

      expect(toApiError(error)).toMatchObject({ status, code: apiCode });
    },
  );

  it.each([
    ['23514', 'violates check constraint \\"ck_x\\"', 422, 'CHECK_VIOLATION'],
    [
      '23P01',
      'conflicting key value violates exclusion constraint \\"ex_x\\"',
      409,
      'EXCLUSION_VIOLATION',
    ],
    ['P0001', 'record is locked', 422, 'BUSINESS_RULE_VIOLATION'],
  ])(
    'переводит SQLSTATE %s в общий код',
    (sqlState, message, status, apiCode) => {
      expect(toApiError(postgresError(sqlState, message))).toMatchObject({
        status,
        code: apiCode,
      });
    },
  );

  it('берёт доменный код из реестра по имени ограничения или триггера', () => {
    const registry = {
      ck_deals_loss_rules: 'CONFLICT',
      trg_proposals_locked: 'CONCURRENT_MODIFICATION',
    } as const;

    expect(
      toApiError(
        postgresError(
          '23514',
          'violates check constraint \\"ck_deals_loss_rules\\"',
        ),
        registry,
      ).code,
    ).toBe('CONFLICT');
    expect(
      toApiError(
        postgresError('P0001', 'locked', 'trg_proposals_locked'),
        registry,
      ).code,
    ).toBe('CONCURRENT_MODIFICATION');
  });

  it('берёт доменный код по имени ограничения внешнего ключа (P2003)', () => {
    const error = new Prisma.PrismaClientKnownRequestError('fk', {
      code: 'P2003',
      clientVersion,
      meta: { constraint: 'fk_projects_deal_direction' },
    });

    expect(
      toApiError(error, { fk_projects_deal_direction: 'CONFLICT' }).code,
    ).toBe('CONFLICT');
  });

  it.each([
    ['Project', ['deal_id'], 'CONFLICT'],
    // Тот же набор колонок в другой таблице — другое ограничение
    ['Task', ['deal_id'], 'UNIQUE_VIOLATION'],
    ['Project', ['deal_id', 'code'], 'UNIQUE_VIOLATION'],
  ])(
    'берёт доменный код для UNIQUE по модели и колонкам: %s %j → %s',
    (modelName, target, expected) => {
      const error = new Prisma.PrismaClientKnownRequestError('unique', {
        code: 'P2002',
        clientVersion,
        meta: { modelName, target },
      });

      expect(toApiError(error, { 'Project(deal_id)': 'CONFLICT' }).code).toBe(
        expected,
      );
    },
  );

  it.each([
    ['23505', 409, 'UNIQUE_VIOLATION'],
    ['23503', 409, 'REFERENCE_VIOLATION'],
    ['42P01', 500, 'INTERNAL_ERROR'],
    [undefined, 500, 'INTERNAL_ERROR'],
  ])('ошибка raw SQL %s → %i %s', (sqlState, status, code) => {
    const error = new Prisma.PrismaClientKnownRequestError('raw', {
      code: 'P2010',
      clientVersion,
      meta: { code: sqlState, message: 'Key (email)=(secret@example.com)' },
    });

    const result = toApiError(error);
    expect(result).toMatchObject({ status, code });
    expect(JSON.stringify(result)).not.toContain('secret@example.com');
  });

  it('не раскрывает клиенту текст ошибки БД и данные строки', () => {
    const result = toApiError(
      postgresError('23514', 'violates check constraint \\"ck_x\\"'),
    );

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain('secret@example.com');
    expect(serialized).not.toContain('ck_x');
    expect(serialized).not.toContain('PostgresError');
  });

  it('отвечает 500 без подробностей на ошибку валидации Prisma и неизвестные ошибки', () => {
    const validation = new Prisma.PrismaClientValidationError(
      'Argument `unitPrice` must not be null. /srv/app/dist/services.js:90',
      { clientVersion },
    );

    for (const error of [validation, new Error('boom at /srv/app'), 'text']) {
      expect(toApiError(error)).toEqual({
        status: 500,
        code: 'INTERNAL_ERROR',
        message: ERRORS.INTERNAL_ERROR.message,
      });
    }
  });

  it('отвечает 413 на слишком большое тело запроса', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
      type: 'entity.too.large',
    });

    expect(toApiError(tooLarge)).toMatchObject({
      status: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
  });
});
