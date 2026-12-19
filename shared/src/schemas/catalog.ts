import { z } from 'zod';
import { MESSAGES } from '../messages.js';

export const categoryQuerySchema = z.object({
  category: z
    .string({ error: MESSAGES.VALIDATION_ERROR })
    .regex(/^[a-z0-9-]{1,40}$/, MESSAGES.VALIDATION_ERROR)
    .optional(),
});
export type CategoryQuery = z.infer<typeof categoryQuerySchema>;
