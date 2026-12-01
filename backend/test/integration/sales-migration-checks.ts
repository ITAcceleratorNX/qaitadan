import type { PrismaClient } from '@prisma/client';
import { applyMigrations } from '../support/migrations';

/** До запуска contacts не переносится. Предохранитель обязан сработать до изменения схемы. */
export async function checkSalesMigrationGuard(url: string, db: PrismaClient) {
  applyMigrations(url, { before: 'tz01_07_sales' });
  const [client] = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO clients (id, name, contacts, updated_at)
    VALUES (gen_random_uuid(), 'Клиент с контактами', '{"phone":"+7 700 000 00 00"}', now()) RETURNING id`;
  expect(() => {
    applyMigrations(url);
  }).toThrow('clients.contacts is not empty');
  const [preserved] = await db.$queryRaw<
    { contacts: unknown }[]
  >`SELECT contacts FROM clients WHERE id = ${client?.id}::uuid`;
  expect(preserved?.contacts).toEqual({ phone: '+7 700 000 00 00' });
  const [column] = await db.$queryRaw<{ exists: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_name = 'clients' AND column_name = 'inn') AS exists`;
  expect(column?.exists).toBe(true);
}

/** Имя, реквизит и история рабочего пользователя не теряются при переименовании inn. */
export async function checkSalesMigrationRename(url: string, db: PrismaClient) {
  applyMigrations(url, { before: 'tz01_07_sales' });
  const [client] = await db.$queryRaw<{ id: string }[]>`
    INSERT INTO clients (id, name, inn, notes, updated_at)
    VALUES (gen_random_uuid(), 'Клиент до продаж', '123456789013', 'Сохранить', now()) RETURNING id`;
  applyMigrations(url);
  const [after] = await db.$queryRaw<
    { name: string; bin: string; notes: string }[]
  >`
    SELECT name, bin_iin AS bin, notes FROM clients WHERE id = ${client?.id}::uuid`;
  expect(after).toEqual({
    name: 'Клиент до продаж',
    bin: '123456789013',
    notes: 'Сохранить',
  });
  const [removed] = await db.$queryRaw<{ count: bigint }[]>`
    SELECT count(*) FROM information_schema.columns
    WHERE table_name = 'clients' AND column_name IN ('inn', 'contacts')`;
  expect(removed?.count).toBe(0n);
}
