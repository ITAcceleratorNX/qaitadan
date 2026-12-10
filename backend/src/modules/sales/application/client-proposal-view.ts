import { z } from 'zod';
/** Белый список клиентского документа и сохранённого снимка отправленной редакции. */
export const clientProposalView = z.object({
  title: z.string(),
  dealTitle: z.string(),
  clientName: z.string(),
  authorName: z.string().nullable(),
  directionName: z.string().nullable(),
  directionId: z.string().nullable(),
  number: z.number().int(),
  currency: z.string(),
  totalAmount: z.string(),
  projectPrice: z.boolean(),
  validUntil: z.string().nullable(),
  createdAt: z.string(),
  services: z.array(
    z.object({
      name: z.string(),
      billingType: z.string(),
      workUnitId: z.string().nullable(),
      unitName: z.string().nullable(),
      volume: z.string().nullable(),
      quantity: z.string(),
    }),
  ),
});
export type ClientProposalView = z.infer<typeof clientProposalView>;
