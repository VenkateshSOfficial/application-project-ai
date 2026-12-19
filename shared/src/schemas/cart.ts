import { z } from 'zod';
import { MAX_LINE_QUANTITY } from '../contracts.js';
import { MESSAGES } from '../messages.js';

const positiveInt = z
  .number({ error: MESSAGES.VALIDATION_ERROR })
  .int(MESSAGES.VALIDATION_ERROR)
  .positive(MESSAGES.VALIDATION_ERROR);

export const addToCartSchema = z.object({ productId: positiveInt });
export type AddToCartInput = z.infer<typeof addToCartSchema>;

export const updateQuantitySchema = z.object({
  quantity: z
    .number({ error: MESSAGES.VALIDATION_ERROR })
    .int(MESSAGES.VALIDATION_ERROR)
    .min(1, MESSAGES.VALIDATION_ERROR)
    .max(MAX_LINE_QUANTITY, MESSAGES.VALIDATION_ERROR),
});
export type UpdateQuantityInput = z.infer<typeof updateQuantitySchema>;

/** Route param: digits only, converted to a positive integer. */
export const productIdParam = z.object({
  productId: z
    .string({ error: MESSAGES.VALIDATION_ERROR })
    .regex(/^[1-9]\d{0,9}$/, MESSAGES.VALIDATION_ERROR)
    .transform(Number)
    .pipe(z.number().int().max(2147483647, MESSAGES.VALIDATION_ERROR)),
});
export type ProductIdParam = z.infer<typeof productIdParam>;
