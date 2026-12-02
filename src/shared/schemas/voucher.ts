import { z } from 'zod';
import { normalizeWhitespaceNfc } from './checkout';

export const adminCreateVoucherSchema = z.object({
  userId: z.uuid(),
  discountPercent: z.number().int().min(1).max(100),
  title: z
    .string()
    .transform(normalizeWhitespaceNfc)
    .pipe(z.string().max(120))
    .optional(),
  note: z
    .string()
    .transform(normalizeWhitespaceNfc)
    .pipe(z.string().max(300))
    .optional(),
});

export const ackVoucherNotificationsSchema = z.object({
  voucherIds: z.array(z.uuid()).min(1).max(50),
});

export type AdminCreateVoucherInput = z.infer<typeof adminCreateVoucherSchema>;
export type AckVoucherNotificationsInput = z.infer<typeof ackVoucherNotificationsSchema>;
