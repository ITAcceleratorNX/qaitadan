import { type AccessContext, P, projectsInScope } from '../../../access/policy';
import type { DatabaseClient } from '../../../platform/records';
import {
  businessDateToUtc,
  utcToBusinessDate,
} from '../../../platform/time/business-date';
import type { ClientSummary, ContactFields } from './sales.types';

/** На странице нужен один факт доступа, а не вся история сделок каждого клиента. */
export function clientInclude(access: AccessContext) {
  const directions = access.scopesFor(P.CLIENT_READ).get('RESPONSIBLE');
  return {
    deals: {
      select: { responsibleUserId: true, directionId: true },
      where: {
        responsibleUserId: access.userId,
        ...(directions
          ? {
              OR: [
                { directionId: { in: [...directions] } },
                { directionId: null },
              ],
            }
          : {}),
      },
      take: 1,
    },
    projects: {
      where: projectsInScope(access, P.CLIENT_READ),
      select: { directionId: true },
      take: 1,
    },
    _count: { select: { deals: true } },
  } as const;
}
export type ClientRecord = Awaited<
  ReturnType<DatabaseClient['client']['findUniqueOrThrow']>
> & {
  readonly deals: readonly {
    readonly responsibleUserId: string;
    readonly directionId: string | null;
  }[];
  readonly projects?: readonly { readonly directionId: string }[];
  readonly _count: { readonly deals: number };
  /** Только в списке клиентов. */
  readonly summary?: ClientSummary;
};

export function clientAudit(row: ClientRecord) {
  return {
    name: row.name,
    type: row.type,
    legalName: row.legalName,
    binIin: row.binIin,
    requisites: row.requisites,
    notes: row.notes,
    isActive: row.isActive,
  };
}
export function contactData<T extends Partial<ContactFields>>({
  consent,
  ...fields
}: T) {
  return {
    ...fields,
    consentGivenOn:
      consent === undefined
        ? undefined
        : consent && businessDateToUtc(consent.givenOn),
    consentBasis: consent === undefined ? undefined : (consent?.basis ?? null),
    consentDocumentRef:
      consent === undefined ? undefined : (consent?.documentRef ?? null),
  };
}
export function contactView<T extends { consentGivenOn: Date | null }>(row: T) {
  return {
    ...row,
    consentGivenOn: row.consentGivenOn && utcToBusinessDate(row.consentGivenOn),
  };
}
export const CONTACT_PERSONAL_FIELDS = [
  'fullName',
  'position',
  'phone',
  'email',
  'consentDocumentRef',
] as const;
