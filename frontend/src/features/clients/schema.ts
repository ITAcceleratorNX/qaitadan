import { z } from 'zod';
import type {
  ClientResponse,
  ContactResponse,
  CreateClientDto,
  CreateContactDto,
} from '../../shared/api/schema';
import {
  optional,
  optionalText,
  orNull,
  requiredText,
} from '../../shared/lib/schema';

/** Размеры полей — как в backend (client.dto.ts). */
const CLIENT_TYPES = [
  'LEGAL_ENTITY',
  'SOLE_PROPRIETOR',
  'INDIVIDUAL',
] as const satisfies readonly CreateClientDto['type'][];

export const clientSchema = z.object({
  name: requiredText(200),
  type: z.enum(CLIENT_TYPES),
  legalName: optionalText(300),
  binIin: optional(
    z
      .string()
      .trim()
      .regex(/^\d{12}$/, 'БИН/ИИН — 12 цифр'),
  ),
  address: optionalText(500),
  bankName: optionalText(200),
  iban: optionalText(34),
  bic: optionalText(11),
  notes: optionalText(2000),
});

export type ClientForm = z.infer<typeof clientSchema>;

export function clientValues(client: ClientResponse | null): ClientForm {
  const requisites = client?.requisites;
  return {
    name: client?.name ?? '',
    type: client?.type ?? 'LEGAL_ENTITY',
    legalName: client?.legalName ?? '',
    binIin: client?.binIin ?? '',
    address: requisites?.address ?? '',
    bankName: requisites?.bankName ?? '',
    iban: requisites?.iban ?? '',
    bic: requisites?.bic ?? '',
    notes: client?.notes ?? '',
  };
}

/** Реквизиты необязательны: для новой заявки достаточно названия. */
export function clientBody(values: ClientForm): CreateClientDto {
  const requisites = {
    address: orNull(values.address),
    bankName: orNull(values.bankName),
    iban: orNull(values.iban),
    bic: orNull(values.bic),
  };
  const hasRequisites = Object.values(requisites).some((v) => v !== null);
  return {
    name: values.name.trim(),
    type: values.type,
    legalName: orNull(values.legalName),
    binIin: orNull(values.binIin),
    requisites: hasRequisites ? requisites : null,
    notes: orNull(values.notes),
  };
}

export const contactSchema = z.object({
  fullName: requiredText(200),
  position: optionalText(100),
  phone: optionalText(50),
  email: optional(z.email('Проверьте email').max(254)),
  isPrimary: z.boolean(),
});

export type ContactForm = z.infer<typeof contactSchema>;

export function contactValues(contact: ContactResponse | null): ContactForm {
  return {
    fullName: contact?.fullName ?? '',
    position: contact?.position ?? '',
    phone: contact?.phone ?? '',
    email: contact?.email ?? '',
    isPrimary: contact?.isPrimary ?? false,
  };
}

export function contactBody(values: ContactForm): CreateContactDto {
  return {
    fullName: values.fullName.trim(),
    position: orNull(values.position),
    phone: orNull(values.phone),
    email: orNull(values.email),
    isPrimary: values.isPrimary,
  };
}
