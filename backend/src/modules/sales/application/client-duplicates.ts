import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { type AccessContext, P, type Permission } from '../../../access/policy';
import { DomainError } from '../../../platform/errors/domain-error';
import { ClientAccess } from './client-access';

export interface DuplicateProbe {
  readonly name?: string | null;
  readonly binIin?: string | null;
  readonly phone?: string | null;
  readonly email?: string | null;
  /** Карточка, которую редактируют: сама с собой она не совпадает. */
  readonly exceptId?: string | null;
}
export type DuplicateReason = 'NAME' | 'BIN_IIN' | 'PHONE' | 'EMAIL';
export interface DuplicateCheck {
  readonly visible: {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
    readonly reasons: DuplicateReason[];
  }[];
  /** Есть совпадение с клиентом вне доступа; кто это и почему — не раскрывается. */
  readonly hidden: boolean;
}
interface Row {
  id: string;
  name: string;
  is_active: boolean;
  by_name: boolean;
  by_bin: boolean;
  by_phone: boolean;
  by_email: boolean;
}

/**
 * Поиск дублей клиента (ТЗ): название без формы собственности, знаков и регистра,
 * БИН/ИИН, телефон по последним 10 цифрам, e-mail без регистра.
 * Совпадение — только предупреждение, клиенты не объединяются.
 */
@Injectable()
export class ClientDuplicates {
  constructor(
    private readonly txHost: TransactionHost<TransactionalAdapterPrisma>,
    private readonly scope: ClientAccess,
  ) {}
  async check(
    access: AccessContext,
    probe: DuplicateProbe,
  ): Promise<DuplicateCheck> {
    const rows = await this.matches(probe);
    if (rows.length === 0) return { visible: [], hidden: false };
    const ids = rows.map((row) => row.id);
    const [minimal, full] = await Promise.all([
      this.visibleIds(access, ids, P.CLIENT_MINIMAL_READ),
      this.visibleIds(access, ids, P.CLIENT_READ),
    ]);
    const visible: DuplicateCheck['visible'][number][] = [];
    let hidden = false;
    for (const row of rows) {
      // Контакты видны только с полной карточкой: иначе совпадение по ним скрыто.
      const reasons: DuplicateReason[] = [];
      if (minimal.has(row.id)) {
        if (row.by_name) reasons.push('NAME');
        if (row.by_bin) reasons.push('BIN_IIN');
      }
      if (full.has(row.id)) {
        if (row.by_phone) reasons.push('PHONE');
        if (row.by_email) reasons.push('EMAIL');
      }
      const total = [row.by_name, row.by_bin, row.by_phone, row.by_email];
      if (total.filter(Boolean).length > reasons.length) hidden = true;
      if (reasons.length > 0)
        visible.push({
          id: row.id,
          name: row.name,
          isActive: row.is_active,
          reasons,
        });
    }
    return { visible, hidden };
  }
  /** Новый клиент не создаётся, если совпадает с невидимым: ответ нейтральный. */
  async assertNoHidden(access: AccessContext, probe: DuplicateProbe) {
    if ((await this.check(access, probe)).hidden)
      throw new DomainError('CLIENT_DUPLICATE_HIDDEN');
  }
  private async visibleIds(
    access: AccessContext,
    ids: string[],
    permission: Permission,
  ) {
    const rows = await this.txHost.tx.client.findMany({
      where: {
        AND: [{ id: { in: ids } }, this.scope.where(access, permission)],
      },
      select: { id: true },
    });
    return new Set(rows.map((row) => row.id));
  }
  private matches(probe: DuplicateProbe) {
    const name = probe.name?.trim() || null;
    const bin = probe.binIin?.trim() || null;
    const digits = probe.phone?.replace(/\D/g, '') ?? '';
    const phone = digits.length >= 7 ? digits.slice(-10) : null;
    const email = probe.email?.trim().toLowerCase() || null;
    if (!name && !bin && !phone && !email) return Promise.resolve([]);
    const except = probe.exceptId ?? null;
    return this.txHost.tx.$queryRaw<Row[]>`
      WITH probe AS (
        SELECT regexp_replace(
                 regexp_replace(lower(${name}::text), '^\\s*(тоо|ип|ао|оао|зао|ооо|чп|llp|llc|ltd)\\M', ''),
                 '[^[:alnum:]]', '', 'g') AS name
      ), found AS (
        SELECT c.id, c.name, c.is_active,
          (p.name <> '' AND regexp_replace(
             regexp_replace(lower(c.name), '^\\s*(тоо|ип|ао|оао|зао|ооо|чп|llp|llc|ltd)\\M', ''),
             '[^[:alnum:]]', '', 'g') = p.name) AS by_name,
          (${bin}::text IS NOT NULL AND c.bin_iin = ${bin}::text) AS by_bin,
          (${phone}::text IS NOT NULL AND EXISTS (
             SELECT 1 FROM client_contacts k WHERE k.client_id = c.id AND k.anonymized_at IS NULL
               AND right(regexp_replace(k.phone, '\\D', '', 'g'), 10) = ${phone}::text)) AS by_phone,
          (${email}::text IS NOT NULL AND EXISTS (
             SELECT 1 FROM client_contacts k WHERE k.client_id = c.id AND k.anonymized_at IS NULL
               AND lower(btrim(k.email)) = ${email}::text)) AS by_email
        FROM clients c CROSS JOIN probe p
        WHERE ${except}::uuid IS NULL OR c.id <> ${except}::uuid
      )
      SELECT * FROM found WHERE by_name OR by_bin OR by_phone OR by_email
      ORDER BY name, id LIMIT 20`;
  }
}
