import { z } from 'zod';
import type {
  EmployeeResponse,
  PaymentTermResponse,
} from '../../shared/api/schema';
import { today } from '../../shared/lib/format';
import {
  decimalOrNull,
  money,
  optional,
  optionalText,
  orNull,
  requiredText,
} from '../../shared/lib/schema';

/** Размеры полей — как в backend (employee.dto.ts). */
const CATEGORIES = [
  'STAFF',
  'FREELANCER',
] as const satisfies readonly EmployeeResponse['category'][];

export const employeeSchema = z
  .object({
    fullName: requiredText(200).min(2, 'Не короче 2 символов'),
    category: z.enum(CATEGORIES),
    isProjectPerformer: z.boolean(),
    isOrganization: z.boolean(),
    specializations: z.array(
      z.object({
        name: z.string().min(1, 'Выберите специализацию'),
        level: z.string(),
      }),
    ),
    directionIds: z.array(z.string()),
    position: optionalText(100),
    email: optional(z.email('Проверьте email').max(254)),
    phone: optionalText(50),
    notes: optionalText(2000),
    managerUserId: z.string(),
    consentBasis: z.string(),
    consentGivenOn: z.string(),
    consentDocumentRef: optionalText(300),
  })
  .superRefine((value, context) => {
    const names = value.specializations.map(({ name }) => name);
    names.forEach((name, index) => {
      if (name && names.indexOf(name) !== index)
        context.addIssue({
          code: 'custom',
          path: ['specializations', index, 'name'],
          message: 'Специализация уже выбрана',
        });
    });
    if (value.isProjectPerformer && names.filter(Boolean).length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['specializations'],
        message: 'Укажите специализацию проектного исполнителя',
      });
    }
    if (value.isProjectPerformer && value.directionIds.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['directionIds'],
        message: 'Укажите направление проектного исполнителя',
      });
    }
    if (value.consentBasis && !value.consentGivenOn) {
      context.addIssue({
        code: 'custom',
        path: ['consentGivenOn'],
        message: 'Укажите дату согласия',
      });
    }
  });

export type EmployeeForm = z.infer<typeof employeeSchema>;

const LEVELS = ['JUNIOR', 'MIDDLE', 'SENIOR'] as const;
const levelOf = (code: string) => LEVELS.find((level) => level === code);

/** Новый сотрудник работает в направлении, которое выбрано в шапке. */
export function employeeValues(
  employee: EmployeeResponse | null,
  directionId: string | undefined,
): EmployeeForm {
  const consent = employee?.consent;
  return {
    fullName: employee?.fullName ?? '',
    category: employee?.category ?? 'STAFF',
    isProjectPerformer: employee?.isProjectPerformer ?? true,
    isOrganization: employee?.isOrganization ?? false,
    specializations:
      employee?.specializations.map(({ name, level }) => ({
        name,
        level: level ?? '',
      })) ?? [],
    directionIds:
      employee?.directions.map(({ id }) => id) ??
      (directionId ? [directionId] : []),
    position: employee?.position ?? '',
    email: employee?.email ?? '',
    phone: employee?.phone ?? '',
    notes: employee?.notes ?? '',
    managerUserId: employee?.managerUser?.id ?? '',
    consentBasis: consent?.basis ?? '',
    consentGivenOn: consent?.givenOn ?? '',
    consentDocumentRef: consent?.documentRef ?? '',
  };
}

const CONSENT_BASES = [
  'EMPLOYMENT_CONTRACT',
  'SERVICE_CONTRACT',
  'WRITTEN',
  'OTHER',
] as const satisfies readonly NonNullable<
  EmployeeResponse['consent']
>['basis'][];

const consentBasis = (code: string) =>
  CONSENT_BASES.find((basis) => basis === code);

export function employeeBody(values: EmployeeForm) {
  const basis = consentBasis(values.consentBasis);
  return {
    fullName: values.fullName.trim(),
    category: values.category,
    isProjectPerformer: values.isProjectPerformer,
    isOrganization: values.category === 'FREELANCER' && values.isOrganization,
    specializations: values.specializations.map(({ name, level }) => ({
      name,
      level: levelOf(level) ?? null,
    })),
    directionIds: values.directionIds,
    position: orNull(values.position),
    email: orNull(values.email),
    phone: orNull(values.phone),
    notes: orNull(values.notes),
    managerUserId: orNull(values.managerUserId),
    consent: basis
      ? {
          givenOn: values.consentGivenOn,
          basis,
          documentRef: orNull(values.consentDocumentRef),
        }
      : null,
  };
}

export const anonymizeSchema = z.object({
  reason: requiredText(500).min(5, 'Не короче 5 символов'),
  confirmed: z
    .boolean()
    .refine((value) => value, 'Подтвердите, что понимаете последствия'),
});

export type AnonymizeForm = z.infer<typeof anonymizeSchema>;

type Scheme = PaymentTermResponse['scheme'];
type AmountField = 'fixedAmount' | 'perProjectAmount' | 'unitRate';

/** Какие суммы спросить у схемы; набор полей проверяет и backend. */
export const AMOUNTS: Record<Scheme, AmountField[]> = {
  FIXED: ['fixedAmount'],
  PER_PROJECT: ['perProjectAmount'],
  FIXED_PLUS_PER_PROJECT: ['fixedAmount', 'perProjectAmount'],
  PER_UNIT: ['unitRate'],
  MANUAL: ['fixedAmount'],
};

const SCHEMES = [
  'FIXED',
  'PER_PROJECT',
  'FIXED_PLUS_PER_PROJECT',
  'PER_UNIT',
  'MANUAL',
] as const satisfies readonly Scheme[];

export const paymentTermSchema = z
  .object({
    scheme: z.enum(SCHEMES),
    fixedAmount: optional(money()),
    perProjectAmount: optional(money()),
    unitRate: optional(money()),
    workUnitId: z.string(),
    currency: z.string().length(3),
    comment: optionalText(500),
    reason: z.string().trim().min(1, 'Укажите основание').max(1000),
    hasTiers: z.boolean(),
    validFrom: z.string().min(1, 'Укажите дату'),
  })
  .superRefine((term, context) => {
    const manual = term.scheme === 'MANUAL';
    // У MANUAL сумма справочная и необязательная, зато нужен комментарий
    if (!manual) {
      for (const field of AMOUNTS[term.scheme]) {
        if (!term[field] && !(field === 'unitRate' && term.hasTiers)) {
          context.addIssue({
            code: 'custom',
            path: [field],
            message: 'Укажите сумму',
          });
        }
      }
    }
    if (manual && !term.comment.trim()) {
      context.addIssue({
        code: 'custom',
        path: ['comment'],
        message: 'Опишите, за что платим и как считаем',
      });
    }
    if (term.scheme === 'PER_UNIT' && !term.workUnitId) {
      context.addIssue({
        code: 'custom',
        path: ['workUnitId'],
        message: 'Выберите единицу',
      });
    }
  });

export type PaymentTermForm = z.infer<typeof paymentTermSchema>;

export function paymentTermValues(
  term: PaymentTermResponse | null,
): PaymentTermForm {
  return {
    scheme: term?.scheme ?? 'FIXED',
    fixedAmount: term?.fixedAmount ?? '',
    perProjectAmount: term?.perProjectAmount ?? '',
    unitRate: term?.unitRate ?? '',
    workUnitId: term?.workUnit?.id ?? '',
    currency: term?.currency ?? 'KZT',
    comment: term?.comment ?? '',
    reason: '',
    hasTiers: Boolean(term?.tiers.length),
    validFrom: term?.validFrom ?? today(),
  };
}

/** Только суммы этой схемы: остальные могли остаться от прежней. */
export function paymentTermBody(values: PaymentTermForm) {
  const amounts = AMOUNTS[values.scheme];
  const amount = (field: AmountField) =>
    amounts.includes(field) ? decimalOrNull(values[field]) : null;
  return {
    scheme: values.scheme,
    fixedAmount: amount('fixedAmount'),
    perProjectAmount: amount('perProjectAmount'),
    unitRate: amount('unitRate'),
    workUnitId: values.scheme === 'PER_UNIT' ? orNull(values.workUnitId) : null,
    currency: values.currency,
    comment: orNull(values.comment),
    reason: values.reason,
  };
}
