import { z } from 'zod';
import type {
  CreateDealDto,
  CreateDealWithClientDto,
  CreateProposalDto,
  DealResponse,
} from '../../shared/api/schema';
import {
  decimalOrNull,
  money,
  optional,
  orNull,
  positiveDecimal,
  requiredText,
  toDecimal,
} from '../../shared/lib/schema';
import {
  clientBody,
  clientSchema,
  clientValues,
  type ClientForm,
} from '../clients/schema';

/** Размеры полей — как в backend (deal.dto.ts). */
const dealFields = {
  title: requiredText(200),
  contactId: z.string(),
  directionId: z.string(),
  amount: optional(money()),
  expectedCloseOn: z.string(),
};

/** Заявка: существующий клиент или новый, созданный вместе с ней. */
export const newDealSchema = z
  .object({
    ...dealFields,
    clientMode: z.enum(['existing', 'new']),
    clientId: z.string(),
    // Поля нового клиента проверяются, только если его создают вместе с заявкой
    client: z.custom<ClientForm>(),
  })
  .superRefine((value, context) => {
    if (value.clientMode === 'existing') {
      if (!value.clientId) {
        context.addIssue({
          code: 'custom',
          path: ['clientId'],
          message: 'Выберите клиента',
        });
      }
      return;
    }
    const client = clientSchema.safeParse(value.client);
    for (const issue of client.error?.issues ?? []) {
      context.addIssue({
        code: 'custom',
        path: ['client', ...issue.path.map(String)],
        message: issue.message,
      });
    }
  });

export type NewDealForm = z.infer<typeof newDealSchema>;

export function newDealValues(directionId: string | undefined): NewDealForm {
  return {
    title: '',
    contactId: '',
    directionId: directionId ?? '',
    amount: '',
    expectedCloseOn: '',
    clientMode: 'existing',
    clientId: '',
    client: clientValues(null),
  };
}

export const dealSchema = z.object(dealFields);
export type DealForm = z.infer<typeof dealSchema>;

export function dealValues(deal: DealResponse): DealForm {
  return {
    title: deal.title ?? '',
    contactId: deal.contactId ?? '',
    directionId: deal.directionId ?? '',
    amount: deal.amount ?? '',
    expectedCloseOn: deal.expectedCloseOn ?? '',
  };
}

export function dealBody(
  values: DealForm,
  clientId: string,
  withAmount: boolean,
): CreateDealDto {
  return {
    title: values.title.trim(),
    clientId,
    contactId: orNull(values.contactId),
    directionId: orNull(values.directionId),
    // Сумму из согласованного КП вручную не меняют: backend это запрещает
    ...(withAmount ? { amount: decimalOrNull(values.amount) } : {}),
    expectedCloseOn: orNull(values.expectedCloseOn),
  };
}

/** Новый клиент и заявка уходят одним запросом: ошибка не оставит клиента без сделки. */
export function newClientDealBody(
  values: NewDealForm,
): CreateDealWithClientDto {
  const deal = dealBody(values, '', true);
  return {
    client: clientBody(values.client),
    deal: {
      title: deal.title,
      directionId: deal.directionId,
      amount: deal.amount,
      expectedCloseOn: deal.expectedCloseOn,
    },
  };
}

/** Причина и комментарий обязательны; пробелы не считаются. */
export const loseSchema = z.object({
  reasonId: z.string().min(1, 'Выберите причину'),
  comment: requiredText(2000),
});
export type LoseForm = z.infer<typeof loseSchema>;

/**
 * Финальное КП до модуля КП фиксируется вручную: подтверждённые клиентом объём и сумма.
 * В CRM это одна ручная позиция финальной версии КП, согласованная с клиентом.
 */
export const finalProposalSchema = z.object({
  scope: requiredText(200),
  // Как колонка numeric(14,2) у суммы КП
  amount: positiveDecimal(12, 2),
  confirmed: z
    .boolean()
    .refine((value) => value, 'Подтвердите, что клиент согласовал КП'),
});
export type FinalProposalForm = z.infer<typeof finalProposalSchema>;

export function finalProposalBody(
  values: FinalProposalForm,
): CreateProposalDto {
  return {
    kind: 'FINAL',
    currency: 'KZT',
    items: [
      {
        source: 'MANUAL',
        name: values.scope.trim(),
        billingType: 'ONE_TIME',
        quantity: '1',
        unitPrice: toDecimal(values.amount),
      },
    ],
  };
}
