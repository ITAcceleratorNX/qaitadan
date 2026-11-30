import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/** Локали, в которых PostgreSQL не меняет регистр кириллицы (lower('Ё') = 'Ё'). */
const NON_UNICODE_CTYPES = new Set(['C', 'POSIX']);

/**
 * Поиск без учёта регистра (ILIKE, mode: 'insensitive') по русским названиям работает, только если
 * база создана с UTF-8 локалью (например, en_US.UTF-8 или ru_RU.UTF-8). С локалью C поиск молча
 * перестаёт находить «Съёмка» по запросу «съёмка». Ошибки нет, поэтому предупреждаем при старте.
 * Найдено тестом в PR-0e.
 */
@Injectable()
export class DatabaseLocaleCheck implements OnApplicationBootstrap {
  private readonly logger = new Logger('DatabaseLocale');

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      // Не current_setting('lc_ctype'): в PostgreSQL 16 этого параметра больше нет
      const [row] = await this.prisma.$queryRaw<{ ctype: string }[]>`
        SELECT datctype AS ctype FROM pg_database
        WHERE datname = current_database()`;
      const ctype = row?.ctype ?? 'unknown';
      if (NON_UNICODE_CTYPES.has(ctype)) {
        this.logger.warn(
          `Database LC_CTYPE is "${ctype}": case-insensitive search for Cyrillic will not work. ` +
            'Create the database with a UTF-8 locale (e.g. en_US.UTF-8).',
        );
      }
    } catch (error) {
      this.logger.warn(
        `Could not check database locale: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
