import { z } from 'zod';
import { MESSAGES } from '../messages.js';

export const emailSchema = z
  .string({ error: MESSAGES.REQUIRED })
  .trim()
  .toLowerCase()
  .min(1, MESSAGES.REQUIRED)
  .max(254, MESSAGES.EMAIL_INVALID)
  .pipe(z.email(MESSAGES.EMAIL_INVALID));

const nameSchema = z
  .string({ error: MESSAGES.REQUIRED })
  .trim()
  .min(1, MESSAGES.REQUIRED)
  .max(50, MESSAGES.NAME_TOO_LONG);

const newPasswordSchema = z
  .string({ error: MESSAGES.REQUIRED })
  .min(1, MESSAGES.REQUIRED)
  .refine(
    (p) => p.length >= 8 && p.length <= 128 && /[A-Za-z]/.test(p) && /\d/.test(p),
    MESSAGES.PASSWORD_WEAK,
  );

export const signupSchema = z
  .object({
    firstName: nameSchema,
    lastName: nameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: z.string({ error: MESSAGES.REQUIRED }).min(1, MESSAGES.REQUIRED),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ['confirmPassword'],
    message: MESSAGES.PASSWORD_MISMATCH,
  });
export type SignupInput = z.infer<typeof signupSchema>;

/** Login: email is trimmed and lowercased but only required to be non-empty, so one message covers every failure. */
export const loginSchema = z.object({
  email: z
    .string({ error: MESSAGES.REQUIRED })
    .trim()
    .toLowerCase()
    .min(1, MESSAGES.REQUIRED)
    .max(254, MESSAGES.REQUIRED),
  password: z.string({ error: MESSAGES.REQUIRED }).min(1, MESSAGES.REQUIRED).max(128, MESSAGES.REQUIRED),
});
export type LoginInput = z.infer<typeof loginSchema>;

/** Turns a zod error into `{ field: firstMessage }`. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.') || '_';
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
